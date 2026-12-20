"""
RecrutSmart : le service IA (FastAPI), le chef d'orchestre
- se connecte à Supabase (avec la clé de service) et à Groq (l'IA)
- routes :
    /sante        vérifie que le serveur, Supabase et Groq répondent
    /preparer-cv  le site envoie le texte d'un CV déposé ; l'IA prépare la fiche (rien n'est enregistré)
    /publier-cv   le candidat a cliqué sur « Publier mon CV » : tout est enregistré (analyse.py)
    /rechercher   la recherche des recruteurs, avec l'agent qui affine (recherche.py) ;
                  la réponse arrive en direct : chaque étape au moment où elle commence, puis le résultat
    /assistant    la discussion avec l'assistant (recruteur ou candidat), gardée 30 jours (assistant.py)
"""
import json
import os
import queue
import re
import threading
import time

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from openai import OpenAI
from pydantic import BaseModel
from supabase import create_client

import analyse
import assistant
import recherche

# ─── Les clés, lues dans le fichier .env (jamais écrites dans le code) ───
load_dotenv()

supabase = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

groq = OpenAI(api_key=os.environ["GROQ_API_KEY"], base_url="https://api.groq.com/openai/v1")
MODELE = "openai/gpt-oss-20b"           # le modèle principal
MODELE_SECOURS = "qwen/qwen3.8-27b"     # prend le relais si le quota du principal est épuisé


# Le compte rendu en direct d'une recherche : chaque recherche tourne dans son propre fil (thread),
# qui range ici la fonction qui annonce ses étapes au site (une attente de quota est aussi annoncée)
_fil = threading.local()


def _signaler(texte: str) -> None:
    fonction = getattr(_fil, "signaler", None)
    if fonction:
        fonction(texte)


def _attente_demandee(erreur) -> float:
    """Le temps d'attente demandé par Groq quand le quota de la minute est atteint (5 s par défaut, 20 s au plus)."""
    try:
        return min(float(erreur.response.headers.get("retry-after")), 20.0)
    except Exception:
        m = re.search(r"try again in ([\d.]+)s", str(erreur))
        return min(float(m.group(1)), 20.0) if m else 5.0


def demander_ia(messages: list, max_tokens: int = 4000, modele: str = MODELE) -> dict:
    """
    Envoie une demande à l'IA et rend sa réponse en JSON.
    Réponse inutilisable ou quota atteint : second essai, puis modèle de secours,
    puis, si le secours est aussi saturé, on attend le temps demandé par Groq et on réessaie une dernière fois.
    """
    essais = (modele, modele, MODELE_SECOURS, modele)
    for numero, modele_essai in enumerate(essais):
        try:
            reponse = groq.chat.completions.create(
                model=modele_essai,
                messages=messages,
                max_tokens=max_tokens,
                temperature=0.1,
                response_format={"type": "json_object"},
            )
            texte = reponse.choices[0].message.content or ""
            return json.loads(texte[texte.find("{"): texte.rfind("}") + 1])
        except Exception as erreur:
            message = str(erreur).lower()
            quota = any(m in message for m in ("429", "413", "503", "rate limit", "over capacity"))
            json_rate = isinstance(erreur, json.JSONDecodeError) or "validate json" in message
            if not (quota or json_rate) or numero == len(essais) - 1:
                raise
            if quota and modele_essai == MODELE_SECOURS:
                attente = _attente_demandee(erreur)
                print(f"[IA] Quota de la minute atteint : attente de {attente:.0f} s")
                _signaler(f"Le service d'IA est saturé : j'attends {attente:.0f} s avant de reprendre")
                time.sleep(attente)
            else:
                print(f"[IA] Réponse inutilisable ou quota atteint → nouvel essai ({str(erreur)[:100]})")
                if quota and essais[numero + 1] == MODELE_SECOURS:
                    _signaler("Le service d'IA est saturé : je passe au modèle de secours")


def utilisateur_connecte(authorization: str | None) -> str:
    """Rend l'identifiant de l'utilisateur à partir du jeton envoyé par le site (Supabase Auth)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Connexion requise.")
    try:
        reponse = supabase.auth.get_user(authorization.split(" ", 1)[1])
        return reponse.user.id
    except Exception:
        raise HTTPException(status_code=401, detail="Session invalide ou expirée.")


# ─── L'application ───
app = FastAPI(title="RecrutSmart IA")

# Le site (sur une autre adresse) a le droit d'appeler ce serveur
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class DemandePreparation(BaseModel):
    texte: str              # le texte du CV, extrait par le site


class DemandePublication(BaseModel):
    cv_id: int
    fiche: dict             # la fiche relue (et corrigée) par le candidat


class DemandeAssistant(BaseModel):
    message: str
    conversation_id: int | None = None   # absent : une nouvelle conversation commence
    brouillon_cv: str | None = None      # candidat : le texte du CV déposé, pas encore publié (gardé par le navigateur)


class DemandeRecherche(BaseModel):
    texte: str              # ce que le recruteur a tapé dans la barre de recherche


@app.get("/sante")
def sante():
    """Vérifie que tout répond : le serveur, Supabase et Groq (aucun token consommé)."""
    lieux = supabase.table("lieux_residence").select("id", count="exact").limit(1).execute()
    modeles = [m.id for m in groq.models.list().data]
    return {
        "serveur": "ok",
        "supabase": f"ok : {lieux.count} lieux de résidence",
        "groq": "ok" if MODELE in modeles else f"le modèle {MODELE} est introuvable",
    }


def candidat_connecte(authorization: str | None) -> str:
    """L'utilisateur connecté, s'il est candidat (sinon : refus)."""
    candidat_id = utilisateur_connecte(authorization)
    profil = supabase.table("profils").select("role").eq("id", candidat_id).maybe_single().execute()
    if not profil or not profil.data or profil.data["role"] != "candidat":
        raise HTTPException(status_code=403, detail="Réservé aux candidats.")
    return candidat_id


@app.post("/preparer-cv")
def preparer_cv(demande: DemandePreparation, authorization: str | None = Header(default=None)):
    """
    Le candidat vient de déposer son CV : le site envoie le texte, l'IA prépare la fiche.
    RIEN n'est enregistré : la fiche est seulement rendue au site, pour que le candidat la relise.
    """
    candidat_connecte(authorization)
    try:
        return {"fiche": analyse.preparer_fiche(demande.texte, demander_ia)}
    except ValueError as erreur:
        raise HTTPException(status_code=422, detail=str(erreur))


@app.post("/publier-cv")
def publier_cv(demande: DemandePublication, authorization: str | None = Header(default=None)):
    """
    Le candidat a cliqué sur « Publier mon CV » : le site a rangé le fichier et créé la ligne du CV (inactive).
    1. vérifie que le CV appartient bien au candidat connecté
    2. analyse.py enregistre la fiche et les passages, supprime l'ancien CV, puis active le nouveau
    """
    candidat_id = candidat_connecte(authorization)
    cv = supabase.table("cvs").select("id, candidat_id").eq("id", demande.cv_id).maybe_single().execute()
    if not cv or not cv.data or cv.data["candidat_id"] != candidat_id:
        raise HTTPException(status_code=404, detail="CV introuvable.")
    return {"fiche": analyse.publier_cv(demande.cv_id, candidat_id, demande.fiche, supabase)}


def demander_texte(messages: list, max_tokens: int = 1500) -> str:
    """
    Une réponse en texte libre (Markdown) pour l'assistant : modèle principal, puis secours si le quota est atteint.
    gpt-oss tente parfois d'appeler un outil que l'on ne fournit pas : on réessaie avec un rappel.
    """
    for numero, modele in enumerate((MODELE, MODELE, MODELE_SECOURS)):
        try:
            reponse = groq.chat.completions.create(model=modele, messages=messages, max_tokens=max_tokens, temperature=0.4)
            texte = (reponse.choices[0].message.content or "").strip()
            texte = re.sub(r"<think>.*?</think>", "", texte, flags=re.S).strip()   # le modèle de secours peut « penser » tout haut
            if texte:
                return texte
        except Exception as erreur:
            if numero == 2:
                raise
            if "called a tool" in str(erreur) or "tool" in str(erreur).lower():
                messages = messages + [{"role": "system", "content": "Rappel : tu n'as accès à aucun outil. Réponds directement."}]
            print(f"[ASSISTANT] nouvel essai ({str(erreur)[:100]})")
    return ""


def message_echec(erreur: Exception) -> str:
    """Le message du recruteur, selon la vraie cause : quota de l'IA, demande refusée par l'IA, ou autre panne."""
    texte = str(erreur).lower()
    if any(m in texte for m in ("429", "413", "503", "rate limit", "over capacity", "quota")):
        return "Le service d'IA est saturé (trop de demandes en peu de temps). Réessayez dans une minute."
    if isinstance(erreur, json.JSONDecodeError) or any(m in texte for m in ("validate json", "content_filter", "content policy", "usage policy", "safety")):
        return ("L'IA n'a pas pu traiter cette demande. Reformulez-la avec des critères liés au poste "
                "(métier, compétences, expérience, lieu, langues…).")
    return "Le serveur a rencontré un problème pendant la recherche. Réessayez."


@app.post("/rechercher")
def rechercher(demande: DemandeRecherche, authorization: str | None = Header(default=None)):
    """
    La recherche d'un recruteur, en langage naturel.
    Le site envoie ce que le recruteur a tapé ; la recherche est enregistrée dans l'historique (table recherches).
    La réponse arrive en direct, une ligne JSON à la fois :
      {"etape": "..."} au début de chaque étape, puis {"resultat": {...}} à la fin (ou {"erreur": "..."}).
    """
    recruteur_id = utilisateur_connecte(authorization)
    profil = supabase.table("profils").select("role").eq("id", recruteur_id).maybe_single().execute()
    if not profil or not profil.data or profil.data["role"] != "recruteur":
        raise HTTPException(status_code=403, detail="La recherche est réservée aux recruteurs.")
    texte = demande.texte.strip()[:500]
    if not texte:
        raise HTTPException(status_code=422, detail="Écrivez ce que vous recherchez.")
    file = queue.Queue()

    def travail():
        _fil.signaler = lambda texte: file.put({"etape": texte})
        try:
            file.put({"resultat": recherche.rechercher_avec_historique(texte, recruteur_id, supabase, demander_ia, _signaler)})
        except Exception as erreur:
            print(f"[RECHERCHE] échec : {erreur}")
            file.put({"erreur": message_echec(erreur)})
        finally:
            file.put(None)      # la fin du compte rendu

    def compte_rendu():
        threading.Thread(target=travail, daemon=True).start()
        while (ligne := file.get()) is not None:
            yield json.dumps(ligne, ensure_ascii=False) + "\n"

    # Pas de mise en mémoire tampon par un intermédiaire : chaque ligne part tout de suite
    return StreamingResponse(compte_rendu(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/assistant")
def parler_a_l_assistant(demande: DemandeAssistant, authorization: str | None = Header(default=None)):
    """Un message à l'assistant : il répond selon que l'on est recruteur ou candidat ; tout est gardé 30 jours."""
    utilisateur_id = utilisateur_connecte(authorization)
    profil = supabase.table("profils").select("id, role, prenom, nom").eq("id", utilisateur_id).maybe_single().execute()
    if not profil or not profil.data:
        raise HTTPException(status_code=403, detail="Profil introuvable.")
    message = demande.message.strip()[:2000]
    if not message:
        raise HTTPException(status_code=422, detail="Écrivez votre message.")
    try:
        # Recruteur : s'il demande des candidats, Matchy lance la vraie recherche (enregistrée dans l'historique)
        chercher = (lambda texte: recherche.rechercher_avec_historique(texte, utilisateur_id, supabase, demander_ia)) \
            if profil.data["role"] == "recruteur" else None
        return assistant.repondre(supabase, profil.data, demande.conversation_id, message,
                                  (demande.brouillon_cv or "")[:8000] or None, demander_texte, demander_ia, chercher)
    except LookupError as erreur:
        raise HTTPException(status_code=404, detail=str(erreur))
    except Exception as erreur:
        print(f"[ASSISTANT] échec : {erreur}")
        raise HTTPException(status_code=503, detail=message_echec(erreur))
