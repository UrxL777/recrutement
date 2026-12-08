"""
RecrutSmart : la recherche des recruteurs, en langage naturel.

La démarche :
  1. l'IA découpe la demande du recruteur (et ses précisions, s'il affine avec l'agent) en critères
  2. LE MÉTIER D'ABORD : s'il est demandé, la recherche par le sens (sans IA, sans token) compare le métier demandé
     à la carte de chaque candidat (son métier, ses postes, ses diplômes : quelques lignes tirées de la fiche)
     et garde les plus proches ; l'IA ne vérifie que ces cartes-là.
     Seuls ceux qui ont le métier passent à la suite : les autres critères ne sont regardés que pour eux.
  3. Python vérifie ce qui se calcule : les années d'expérience, l'âge, le lieu de résidence
  4. pour tout le reste (compétence, langue, loisir…) :
       - la recherche par le sens (pgvector) trouve les passages de CV les plus proches de chaque critère
       - les candidats les plus prometteurs sont choisis : passages proches + mots de la demande écrits dans le CV
       - l'IA lit le RÉSUMÉ du CV de ces candidats (la fiche : métier, postes, compétences, diplômes, certifications,
         langues, qualités, loisirs… pas le CV complet, bien plus long) et répond pour chaque critère :
         trouvé, en partie ou non mentionné, avec la phrase exacte comme preuve
       - ce que le résumé ne montre pas, l'IA le cherche ensuite dans le reste du CV : seulement les passages
         trouvés par le RAG pour ce candidat (le CV complet seulement s'il n'y en a aucun)
       - Python vérifie que la preuve est bien écrite dans le texte lu
  5. Python calcule le score : trouvé = 1, en partie = 0,5, non mentionné = 0 (tous les critères comptent pareil)
Pendant ce temps, chaque étape est annoncée au moment où elle commence (signaler) : le site l'affiche
sous le sablier, comme un compte rendu en direct.

L'historique (table recherches) : chaque recherche y est enregistrée (qui, ce qu'il a tapé, ce que l'agent a compris,
les résultats, la date à la seconde). Avant de relire les CV, on y regarde : si la même demande a déjà été faite
il y a moins de 30 jours et qu'aucun CV n'a été publié depuis, son résultat est repris tel quel, sans IA (aucun token dépensé).
Si des CV ont été publiés (ou des fiches corrigées) depuis, l'IA ne lit QUE ceux-là, et leurs candidats sont
classés avec les anciens résultats : personne n'est oublié, et les CV déjà lus ne coûtent rien.
"""
import json
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone

from analyse import calculer_embeddings

NB_PASSAGES_PAR_CRITERE = 40   # passages proches demandés à la base, pour chaque critère
NB_CANDIDATS_VERIFIES = 40     # l'IA lit le résumé du CV des candidats les plus prometteurs
NB_CARTES_VERIFIEES = 60       # cartes « métier » les plus proches (choisies sans IA) que l'IA vérifie
LONGUEUR_MAX_CV = 3000         # caractères du résumé envoyés à l'IA pour chaque candidat vérifié
CANDIDATS_PAR_APPEL = 5        # candidats vérifiés en un seul appel à l'IA
CARTES_PAR_APPEL = 30          # cartes « métier » (quelques lignes chacune) vérifiées en un seul appel
NB_RESULTATS = 20
REPRISE_MAX = timedelta(days=30)   # un résultat de l'historique n'est repris que s'il a moins de 30 jours
TYPES = ("experience_min", "age_min", "age_max", "lieu", "metier", "texte")
TYPES_LUS = ("metier", "texte")   # les critères vérifiés par l'IA dans le texte du CV
POINTS = {"trouve": 1.0, "partiel": 0.5, "absent": 0.0}

PROMPT_CRITERES = """Tu aides un recruteur à trouver des candidats dans une base de CV.
Tu reçois sa demande, puis éventuellement ses précisions successives : la dernière est la plus récente.
Écris la liste complète et à jour des critères recherchés : un critère par idée, sans en oublier et sans en inventer.
Pour chaque critère, donne :
- "critere" : le critère en quelques mots, en français courant, avec les mots exacts du recruteur (« dealer », « chieur », « végétarienne »…) : jamais une simple catégorie comme « métier » ou « loisir », jamais le nom du type ;
- "type" : "experience_min" (un nombre minimum d'années d'expérience), "age_min" (un âge minimum), "age_max" (un âge maximum), "lieu" (l'endroit où vit le candidat) "metier" (le métier ou le poste recherché) ou "texte" (tout le reste : compétence, outil, diplôme, langue, loisir, habitude, qualité, religion, alimentation…) ;
- "valeur" : le nombre pour experience_min, age_min et age_max ; la liste des lieux acceptés pour lieu ; null pour texte.
Si une précision retire ou remplace un critère, applique-la.
Écris aussi "message" : une phrase courte qui dit au recruteur ce que tu vas rechercher.
Réponds uniquement en JSON : {"criteres": [{"critere": "...", "type": "...", "valeur": null}], "message": "..."}"""

PROMPT_VERIFICATION = """Tu vérifies si des candidats correspondent aux critères d'un recruteur.
Pour chaque candidat, tu reçois le texte de son CV. Pour chaque critère, réponds :
- "statut" : "trouve" si le CV dit ce que le critère demande, même avec une nuance (« un peu », « parfois ») ; "partiel" seulement pour un niveau plus faible que demandé (une langue en notions quand on demande « courant ») ou une information qui le laisse supposer sans le dire ; "absent" si le CV n'en parle pas, dit le contraire, ou parle d'autre chose ;
Sois strict : le recruteur veut exactement ce qu'il demande. Un métier voisin ou du même domaine n'est pas le métier demandé (une aide-soignante n'est pas une infirmière) : "absent".
- "preuve" : la phrase du CV qui justifie ta réponse, recopiée mot pour mot, ou null si le statut est "absent".
- "explication" : pour le recruteur, une courte phrase en français correct qui dit pourquoi (sans deux-points, sans liste), null si le statut est "absent". Commence par « Il » ou « Elle », d'après le prénom et le métier du candidat (« Directrice », « Cheffe » : « Elle »), et conjugue à la 3e personne, en français correct (« Je ne bois pas d'alcool » → « Il ne boit **pas d'alcool**. »). Reprends les mots du CV, pas ceux du recruteur (le CV dit « pas d'alcool » et le recruteur « jamais d'alcool » : écris « pas d'alcool »). Termine par un point. Entoure de ** ** les mots qui répondent à la recherche : « Il a des compétences en **Excel**. », « Il parle **dioula**, sa langue maternelle. », « Il a le **permis C**. », « Cheffe de cuisine au Restaurant Le Baobab, elle encadre une **équipe de 10 cuisiniers**. ». Pas de remarque sur ce qui manque (« sans préciser le niveau ») : dis seulement ce que le candidat a. N'ajoute rien que le CV ne dit pas.
Dans une liste (compétences, langues, qualités…), recopie seulement l'élément utile (« Python »), pas toute la liste.
Une langue « parle allemand », « parle anglais » demande de pouvoir s'en servir : un niveau « notions », « débutant », « scolaire » ou A1-A2 est "partiel", jamais "trouve".
Un intitulé de poste seul ne prouve pas une action : « Directrice », « Chef de projet », « Chef d'atelier » laissent supposer qu'on encadre une équipe sans le dire : "partiel". Pour "trouve", il faut une phrase qui dit l'action (« Encadrement de 4 apprentis »). Une équipe chiffrée sous un poste de chef (« Équipe de 10 cuisiniers » sous « Cheffe de cuisine ») dit l'action : "trouve".
Une phrase générale n'est qu'une supposition : « je mange de tout » pour « mange des omelettes », « sportif » pour « joue au football » : "partiel". Une phrase qui cite exactement le critère, même dans une autre partie du CV (« j'aime cuisiner des omelettes » dans les loisirs), est "trouve" : lis tout le CV, loisirs et informations personnelles compris.
Le masculin et le féminin, le singulier et le pluriel d'un même mot comptent pareil : « Végétalien » répond à « végétalienne », « infirmier » à « infirmière ».
Lis le sens exact : une négation (« ne… pas », « pas du tout », « sans ») ou une information opposée contredit le critère, et le statut est alors "absent". Un mot qui ressemble au critère sans avoir le même sens ne compte pas. Ne déduis pas un critère d'une information qui ne le prouve pas : ne pas manger de porc ne dit pas si quelqu'un est végétarien ou non.
Ne déduis JAMAIS une habitude, un comportement ou une opinion de la religion, de l'origine, de l'ethnie, de la situation familiale ou du sexe (« musulman », « témoin de Jéhovah », « adventiste » ne disent pas si quelqu'un boit de l'alcool, mange du porc ou fume) : c'est un préjugé, et le statut est "absent". Seul compte ce que le candidat a écrit sur cette habitude.
Le recruteur peut chercher n'importe quoi, même une information personnelle ou inhabituelle : réponds seulement d'après ce qui est écrit dans le CV.
Ne te fie qu'au CV et n'invente rien.
Réponds uniquement en JSON : {"candidats": [{"cv_id": 0, "criteres": [{"critere": "...", "statut": "...", "preuve": null, "explication": null}]}]}"""


def normaliser(texte) -> str:
    """Minuscules, sans accents ni espaces en trop : « Yopougon, Abidjan » = « yopougon, abidjan »."""
    texte = unicodedata.normalize("NFD", str(texte or "").lower())
    texte = "".join(c for c in texte if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", texte).strip()


def preuve_ecrite(preuve: str, texte_normalise: str) -> bool:
    """
    La preuve est-elle écrite dans le texte lu ? Mot pour mot, ou, pour une liste recopiée avec un petit écart
    (« Compétences : QGIS, Excel » alors que le résumé dit « QGIS, Certification, Excel »), chaque morceau.
    """
    p = normaliser(preuve)
    if p in texte_normalise:
        return True
    morceaux = [m.strip(" .;") for m in re.split(r"[,;]| : | et ", p) if m.strip(" .;")]
    if len(morceaux) > 1 and ":" in morceaux[0]:
        morceaux[0] = morceaux[0].split(":", 1)[1].strip()
    return len(morceaux) > 1 and all(m in texte_normalise for m in morceaux if m)


# ─── 1. L'IA découpe la demande en critères ───────────────────────────────────

def decouper_criteres(messages: list, demander_ia) -> tuple:
    """Les messages du recruteur (la demande, puis ses précisions) → (critères vérifiés, message de l'agent)."""
    texte = "\n".join(
        (f"Demande : {m}" if i == 0 else f"Précision {i} : {m}") for i, m in enumerate(messages)
    )
    reponse = demander_ia([{"role": "system", "content": PROMPT_CRITERES}, {"role": "user", "content": texte}],
                          max_tokens=2000)
    # Un critère « lu » qui ne reprend aucun mot du recruteur a perdu ce qu'il cherchait (« métier » au lieu de « dealer »)
    perdus = [str(c.get("critere")) for c in reponse.get("criteres") or [] if isinstance(c, dict)
              and c.get("type") in TYPES_LUS and not _mots_communs(str(c.get("critere") or ""), texte)]
    if perdus:
        rappel = f"Attention : {', '.join(perdus)} ne reprend aucun mot du recruteur. Chaque critère doit garder ses mots exacts."
        reponse = demander_ia([{"role": "system", "content": PROMPT_CRITERES + "\n" + rappel},
                               {"role": "user", "content": texte}], max_tokens=2000)
    criteres = []
    for c in reponse.get("criteres") or []:
        if not isinstance(c, dict) or not str(c.get("critere") or "").strip():
            continue
        type_critere = c.get("type") if c.get("type") in TYPES else "texte"
        valeur = c.get("valeur")
        if type_critere in ("experience_min", "age_min", "age_max"):
            try:
                valeur = float(valeur)
            except (TypeError, ValueError):
                type_critere, valeur = "texte", None     # pas de nombre utilisable : on cherche dans le texte
        elif type_critere == "lieu":
            valeur = [str(v).strip() for v in (valeur if isinstance(valeur, list) else [valeur]) if str(v or "").strip()]
            if not valeur:
                type_critere, valeur = "texte", None
        else:
            valeur = None
        nom = str(c["critere"]).strip()
        if type_critere in TYPES_LUS and not _mots_communs(nom, texte):
            nom = messages[-1].strip()      # toujours perdu : on cherche avec les mots mêmes du recruteur
        # Expérience et âge : toujours un nom précis (« Au moins 2 ans d'expérience ») ;
        # lieu : le nom de l'IA, sauf si elle a recopié le nom du type
        if type_critere in ("experience_min", "age_min", "age_max") \
                or normaliser(nom).replace(" ", "_") in TYPES or len(nom) < 3:
            nom = nom_lisible(type_critere, valeur) or nom
        criteres.append({"critere": nom, "type": type_critere, "valeur": valeur})
    return criteres, str(reponse.get("message") or "").strip()


def _mots_communs(critere: str, demande: str) -> bool:
    """Le critère reprend-il au moins un mot de la demande (comparés par leur début) ?"""
    demande = normaliser(demande)
    return any(re.search(rf"\b{re.escape(m[:5])}", demande) for m in re.findall(r"[a-z]{3,}", normaliser(critere)))


def nom_lisible(type_critere: str, valeur) -> str | None:
    """Un nom de critère en français courant, pour les critères calculés."""
    if type_critere == "experience_min":
        return f"Au moins {_ans(valeur)} d'expérience"
    if type_critere == "age_min":
        return f"Au moins {_nombre(valeur)} ans"
    if type_critere == "age_max":
        return f"{_nombre(valeur)} ans au plus"
    if type_critere == "lieu":
        return "Vit à " + " ou ".join(valeur)
    return None


# ─── 2. Python vérifie ce qui se calcule ──────────────────────────────────────

def _age(date_naissance) -> int | None:
    try:
        naissance = date.fromisoformat(str(date_naissance))
    except (TypeError, ValueError):
        return None
    aujourd_hui = date.today()
    return aujourd_hui.year - naissance.year - ((aujourd_hui.month, aujourd_hui.day) < (naissance.month, naissance.day))


def age_du_candidat(fiche: dict) -> int | None:
    """Calculé à partir de la date de naissance ; sinon l'âge écrit dans le CV."""
    return _age(fiche.get("date_naissance")) or fiche.get("age")


def _nombre(n: float) -> str:
    return f"{n:g}".replace(".", ",")


def _ans(n: float) -> str:
    """« 1 an », « 2 ans », « 1,5 an »."""
    return f"{_nombre(n)} an" + ("s" if n >= 2 else "")


def duree_lisible(annees) -> str:
    """Une durée en années → « 4 mois », « 1 an », « 3 ans et 2 mois » (jamais « 0,3 an »)."""
    mois_total = round(float(annees) * 12)
    ans, mois = divmod(mois_total, 12)
    morceaux = []
    if ans:
        morceaux.append(f"{ans} an" + ("s" if ans > 1 else ""))
    if mois or not ans:
        morceaux.append(f"{mois} mois")
    return " et ".join(morceaux)


def verifier_par_calcul(critere: dict, candidat: dict, villes: dict) -> dict:
    """
    Vérifie un critère qui se calcule (expérience, âge, lieu) à partir de la fiche et du profil.
    villes : commune → ville (ex. « yopougon » → « abidjan »), d'après la table lieux_residence.
    """
    fiche, type_critere, valeur = candidat["fiche"], critere["type"], critere["valeur"]
    resultat = {"critere": critere["critere"], "statut": "absent", "preuve": None}

    if type_critere == "experience_min":
        annees = fiche.get("annees_experience")
        if annees is None:
            resultat["preuve"] = "Années d'expérience impossibles à calculer : dates absentes du CV."
        else:
            annees = float(annees)
            resultat["statut"] = "trouve" if annees >= valeur else "absent"
            resultat["preuve"] = f"{duree_lisible(annees)} d'expérience, calculés à partir des dates du CV."

    elif type_critere in ("age_min", "age_max"):
        age = age_du_candidat(fiche)
        if age is None:
            resultat["preuve"] = "Âge et date de naissance non mentionnés dans le CV."
        else:
            ok = age >= valeur if type_critere == "age_min" else age <= valeur
            resultat["statut"] = "trouve" if ok else "absent"
            resultat["preuve"] = (f"{age} ans (né(e) le {date.fromisoformat(str(fiche['date_naissance'])).strftime('%d/%m/%Y')})."
                                  if fiche.get("date_naissance") else f"{age} ans, d'après le CV.")

    elif type_critere == "lieu":
        lieux_candidat = [l for l in (candidat["profil"].get("lieu_residence"), fiche.get("localisation")) if l]
        for lieu in lieux_candidat:
            texte_lieu = normaliser(lieu)
            for voulu in valeur:
                v = normaliser(voulu)
                # le lieu est écrit tel quel, ou le candidat vit dans une commune de la ville demandée
                commune_de_la_ville = any(ville == v and re.search(rf"\b{re.escape(commune)}\b", texte_lieu)
                                          for commune, ville in villes.items())
                if v and (re.search(rf"\b{re.escape(v)}\b", texte_lieu) or commune_de_la_ville):
                    resultat["statut"], resultat["preuve"] = "trouve", f"Lieu de résidence : {lieu}"
                    return resultat
        resultat["preuve"] = f"Lieu de résidence : {lieux_candidat[0]}" if lieux_candidat else None
    return resultat


MOTS_VIDES = {"avec", "dans", "pour", "plus", "moins", "sans", "chez", "une", "des", "les", "qui", "que", "est", "sont",
              "personne", "quelqu", "quelquun", "candidat", "candidate", "cherche", "veux", "voudrais", "profil", "aime", "fait"}


def mots_presents(critere: str, texte_cv: str) -> float:
    """
    La part des mots du critère écrits dans le CV (0 à 1), comparés par leur début :
    « végétarienne » retrouve « végétarien ». Ce n'est qu'une présélection : l'IA vérifie le sens ensuite.
    """
    mots = [m for m in re.findall(r"[a-z]{4,}", normaliser(critere)) if m not in MOTS_VIDES]
    if not mots:
        return 0.0
    texte = normaliser(texte_cv)
    return sum(1 for m in mots if re.search(rf"\b{re.escape(m[:7])}", texte)) / len(mots)


# ─── 3. Recherche par le sens, puis vérification par l'IA ─────────────────────

def _liste_de_dicts(valeur, cle: str) -> list:
    """
    L'IA ne renvoie pas toujours exactement la forme demandée : une liste d'objets,
    ou un objet {identifiant: {…}}. On remet tout sous forme de liste d'objets.
    """
    if isinstance(valeur, dict):
        return [{cle: k, **v} for k, v in valeur.items() if isinstance(v, dict)]
    return [v for v in valeur or [] if isinstance(v, dict)] if isinstance(valeur, list) else []


# Pour l'étape « métier d'abord » : l'IA ne voit qu'un résumé, elle ne doit écarter que les métiers différents
CONSIGNE_CARTE = """
ATTENTION : ici tu ne reçois pas le CV entier, seulement un résumé (le métier, les postes, les diplômes).
Ne réponds "absent" que si le métier est clairement différent de celui demandé.
Si le métier correspond mais qu'une précision demandée n'apparaît pas dans ce résumé (une habilitation, un niveau,
une spécialité…), réponds "partiel" : le CV entier sera lu ensuite."""


def carte_metier(candidat: dict) -> str:
    """Le métier d'un candidat en quelques lignes, tirées de sa fiche : titre, postes occupés, diplômes."""
    fiche = candidat["fiche"]
    lignes = [f"Métier : {fiche.get('titre') or 'non précisé'}"]
    for e in fiche.get("experiences") or []:
        if isinstance(e, dict) and e.get("poste"):
            lignes.append(f"Poste : {e['poste']}" + (f" chez {e['entreprise']}" if e.get("entreprise") else ""))
    for f in fiche.get("formations") or []:
        if isinstance(f, dict) and f.get("intitule"):
            lignes.append(f"Formation : {f['intitule']}")
    return "\n".join(lignes)


def _rien(texte: str) -> None:
    """Par défaut, les étapes ne sont annoncées à personne (tests, appels sans site)."""


def _liste(noms: list) -> str:
    return ", ".join(f"« {n} »" for n in noms)


def avec_rubrique(preuve: str, texte: str) -> str:
    """« Python » trouvé dans la ligne « Compétences : … » du résumé devient « Compétences : Python » (plus clair)."""
    for ligne in texte.split("\n"):
        rubrique, _, contenu = ligne.partition(" : ")
        if contenu and normaliser(preuve) in normaliser(contenu) and not normaliser(preuve).startswith(normaliser(rubrique)):
            return f"{rubrique} : {preuve}"
    return preuve


def entete_candidat(candidat: dict) -> str:
    """« Candidat : Awa Doumbia, Directrice des ressources humaines » : le prénom et le métier disent à l'IA « il » ou « elle »."""
    fiche, profil = candidat.get("fiche") or {}, candidat.get("profil") or {}
    nom = " ".join(x for x in (fiche.get("prenom") or profil.get("prenom"), fiche.get("nom") or profil.get("nom")) if x)
    return f"Candidat : {nom or 'nom non précisé'}, {fiche.get('titre') or 'métier non précisé'}"


def fiche_resume(candidat: dict) -> str:
    """Le résumé du CV que lit l'IA : la fiche (déjà extraite à l'analyse), en quelques lignes, au lieu du CV complet."""
    fiche = candidat["fiche"] or {}

    def objets(cle, *champs):
        for o in fiche.get(cle) or []:
            if isinstance(o, dict):
                morceaux = [str(o[c]) for c in champs if o.get(c)]
                if morceaux:
                    yield ", ".join(morceaux)
    lignes = [entete_candidat(candidat)]
    lignes += [f"Poste : {t}" for t in objets("experiences", "poste", "entreprise", "periode")]
    if fiche.get("competences"):
        lignes.append("Compétences : " + ", ".join(str(c) for c in fiche["competences"]))
    lignes += [f"Formation : {t}" for t in objets("formations", "intitule", "etablissement", "periode")]
    lignes += [f"Certification : {t}" for t in objets("certifications", "intitule", "organisme", "periode")]
    lignes += [f"Projet : {t}" for t in objets("projets", "titre", "description")]
    lignes += [f"Langue : {t}" for t in objets("langues", "langue", "niveau")]
    lignes += [f"{r['titre']} : {r['contenu']}" for r in fiche.get("autres_informations") or []
               if isinstance(r, dict) and r.get("titre") and r.get("contenu")]
    # Ce que le candidat a corrigé ou ajouté lui-même dans son résumé : cherché aussi
    if fiche.get("resume_modifie") and fiche.get("resume"):
        lignes.append(f"Écrit par le candidat : {fiche['resume']}")
    # Une fiche vide (analyse ratée) : le début du CV, à défaut
    return "\n".join(lignes) if len(lignes) > 1 else (candidat.get("texte_complet") or "")[:LONGUEUR_MAX_CV]


def plus_proches_du_metier(metiers: list, candidats: list, nombre: int) -> list:
    """
    La présélection du métier, sans IA (aucun token) : le sens du métier demandé est comparé à la carte
    de chaque candidat (calcul local), et les « nombre » cartes les plus proches sont gardées.
    """
    if len(candidats) <= nombre:
        return candidats
    vecteurs = calculer_embeddings([m["critere"] for m in metiers] + [carte_metier(c) for c in candidats])
    demandes, cartes = vecteurs[:len(metiers)], vecteurs[len(metiers):]

    def proximite(a, b):
        return sum(x * y for x, y in zip(a, b)) / ((sum(x * x for x in a) ** 0.5) * (sum(y * y for y in b) ** 0.5) or 1)
    notes = [max(proximite(d, carte) for d in demandes) for carte in cartes]
    ordre = sorted(range(len(candidats)), key=lambda i: -notes[i])
    return [candidats[i] for i in ordre[:nombre]]


def verifier_par_ia(criteres: list, a_verifier: list, demander_ia, texte_de=fiche_resume,
                    par_appel: int = CANDIDATS_PAR_APPEL, consigne: str = "",
                    signaler=_rien, annonce: str = "") -> dict:
    """
    L'IA vérifie les critères « texte » sur les candidats choisis, en lisant le résumé de leur CV
    (ou, pour le métier, leur carte : texte_de choisit ce qui est lu).
    Rend ({cv_id: {critère: {statut, preuve}}}, nombre de candidats non vérifiés). Une preuve absente du CV est retirée.
    """
    resultats, rates = {}, set()
    noms = [c["critere"] for c in criteres]
    groupes = [a_verifier[d:d + par_appel] for d in range(0, len(a_verifier), par_appel)]
    deja_redemande = False
    total, faits = len(a_verifier), 0
    while groupes:
        groupe = groupes.pop(0)
        if annonce:      # l'étape annoncée au site, avec l'avancement quand il y a plusieurs groupes
            if faits < total and len(a_verifier) > par_appel:
                fin = min(faits + len(groupe), total)
                signaler(f"{annonce} : {fin if fin == faits + 1 else f'{faits + 1} à {fin}'} sur {total}")
            elif faits >= total:
                signaler(f"{annonce} : je redemande {len(groupe)} candidat(s) oublié(s)")
            else:
                signaler(annonce)
            faits += len(groupe)
        entree = {"criteres": noms, "candidats": [
            {"cv_id": c["cv_id"], "cv": texte_de(c)[:LONGUEUR_MAX_CV]} for c in groupe]}
        try:
            reponse = demander_ia([{"role": "system", "content": PROMPT_VERIFICATION + consigne},
                                   {"role": "user", "content": json.dumps(entree, ensure_ascii=False)}])
        except Exception as erreur:      # une réponse ratée ne fait pas échouer toute la recherche
            print(f"[RECHERCHE] vérification ratée pour {len(groupe)} candidat(s) : {str(erreur)[:120]}")
            rates.update(c["cv_id"] for c in groupe)
            reponse = {}
        textes_cv = {c["cv_id"]: normaliser(texte_de(c)) for c in groupe}
        for r in _liste_de_dicts(reponse.get("candidats"), "cv_id"):
            try:
                cv_id = int(r.get("cv_id"))
            except (TypeError, ValueError):
                continue
            if cv_id not in textes_cv:
                continue
            for v in _liste_de_dicts(r.get("criteres"), "critere"):
                if v.get("critere") not in noms:
                    continue
                statut = v.get("statut") if v.get("statut") in POINTS else "absent"
                preuve = str(v.get("preuve") or "").strip(" -•*·\t\n") or None
                # Contrôle Python : la preuve doit être écrite dans le CV
                explication = str(v.get("explication") or "").strip() or None
                if statut != "absent" and (not preuve or not preuve_ecrite(preuve, textes_cv[cv_id])):
                    statut, preuve, explication = ("partiel" if statut == "trouve" else "absent"), None, None
                elif preuve:      # « Excel » → « Compétences : Excel », même trouvé dans le reste du CV
                    preuve = avec_rubrique(preuve, fiche_resume(next(c for c in groupe if c["cv_id"] == cv_id)))
                resultats.setdefault(cv_id, {})[v["critere"]] = {"statut": statut, "preuve": preuve,
                                                                "explication": explication if statut != "absent" else None}
        # Un candidat oublié par l'IA dans sa réponse lui est redemandé une fois
        oublies = [c for c in groupe if c["cv_id"] not in resultats]
        if oublies and not deja_redemande:
            deja_redemande = True
            groupes.append(oublies)
    return resultats, len(rates - set(resultats))


def classer(criteres: list, candidats: list, villes: dict, chercher_passages, demander_ia, signaler=_rien) -> tuple:
    """
    Classe les candidats selon les critères. Rend (les candidats qui remplissent au moins un critère,
    le nombre de candidats que l'IA n'a pas pu vérifier).
    chercher_passages(vecteur) → [{cv_id, contenu, similarite}] : la recherche par le sens dans la base.
    """
    par_id = {c["cv_id"]: c for c in candidats}
    metiers = [c for c in criteres if c["type"] == "metier"]
    calcules = [c for c in criteres if c["type"] not in TYPES_LUS]
    textes = [c for c in criteres if c["type"] == "texte"]
    non_verifies = 0

    # 1. Le métier d'abord. La recherche par le sens (sans token) garde les cartes les plus proches du métier demandé,
    #    puis l'IA ne vérifie que celles-là. Seuls les candidats qui ont le métier (au moins en partie) restent.
    verdicts_metier = {}
    if metiers:
        proches = list(par_id.values())
        if len(proches) > NB_CARTES_VERIFIEES:
            signaler(f"Je cherche, parmi {len(proches)} candidats, les {NB_CARTES_VERIFIEES} métiers les plus proches "
                     f"de {_liste([m['critere'] for m in metiers])}")
            proches = plus_proches_du_metier(metiers, proches, NB_CARTES_VERIFIEES)
        verdicts_metier, rates = verifier_par_ia(
            metiers, proches, demander_ia, texte_de=carte_metier, par_appel=CARTES_PAR_APPEL,
            consigne=CONSIGNE_CARTE, signaler=signaler,
            annonce=f"Je vérifie le métier {_liste([m['critere'] for m in metiers])} de {len(proches)} candidat(s)")
        non_verifies += rates
        par_id = {cv_id: cand for cv_id, cand in par_id.items()
                  if any(verdicts_metier.get(cv_id, {}).get(m["critere"], {}).get("statut", "absent") != "absent"
                         for m in metiers)}
        signaler(f"{len(par_id)} candidat(s) ont le métier demandé" if par_id else "Aucun candidat n'a le métier demandé")

    if calcules and par_id:
        signaler(f"Je calcule {_liste([c['critere'] for c in calcules])} pour {len(par_id)} candidat(s)")

    # 2. Les critères calculés (Python, sans IA), pour les candidats restants
    details = {cv_id: {c["critere"]: verifier_par_calcul(c, cand, villes) for c in calcules}
               for cv_id, cand in par_id.items()}
    for cv_id in details:
        for m in metiers:
            details[cv_id][m["critere"]] = {"critere": m["critere"],
                                            **verdicts_metier.get(cv_id, {}).get(m["critere"], {"statut": "absent", "preuve": None})}

    # La présélection, pour chaque critère « texte » : la recherche par le sens (passages proches)
    # et les mots de la demande écrits tels quels dans le CV
    # 3. Le résumé du CV (la fiche), seulement pour les candidats restants : les critères « texte », et le métier relu
    #    (« électricien habilité » : l'habilitation est écrite dans les certifications, pas sur la carte)
    lus = metiers + textes
    proximite = {cv_id: 0.0 for cv_id in par_id}
    passages = {cv_id: [] for cv_id in par_id}     # les morceaux du CV trouvés par le RAG, gardés pour l'étape 4
    if lus and par_id:
        if textes:
            signaler(f"Je cherche dans tous les CV les passages proches de {_liste([c['critere'] for c in textes])}")
        for critere, vecteur in zip(textes, calculer_embeddings([c["critere"] for c in textes])):
            meilleure = {}
            for ligne in chercher_passages(vecteur):
                if ligne["cv_id"] in par_id:
                    if ligne["contenu"] not in passages[ligne["cv_id"]]:
                        passages[ligne["cv_id"]].append(ligne["contenu"])
                    meilleure[ligne["cv_id"]] = max(meilleure.get(ligne["cv_id"], 0.0), float(ligne["similarite"]))
            for cv_id, cand in par_id.items():
                proximite[cv_id] += meilleure.get(cv_id, 0.0) + mots_presents(critere["critere"], cand["texte_complet"])

        # Les candidats les plus prometteurs : critères calculés remplis + proximité avec la demande
        def promesse(cv_id):
            return sum(POINTS[d["statut"]] for d in details[cv_id].values()) + proximite[cv_id]
        a_verifier = sorted(par_id.values(), key=lambda c: -promesse(c["cv_id"]))
        a_lire = a_verifier[:NB_CANDIDATS_VERIFIES]
        verifies, rates = verifier_par_ia(lus, a_lire, demander_ia, signaler=signaler,
                                          annonce=f"Je lis le résumé du CV de {len(a_lire)} candidat(s)")
        non_verifies += rates
        for cv_id in details:
            for c in metiers:      # le verdict sur le résumé remplace celui de la carte, s'il existe
                if c["critere"] in verifies.get(cv_id, {}):
                    details[cv_id][c["critere"]] = {"critere": c["critere"], **verifies[cv_id][c["critere"]]}
            for c in textes:
                v = verifies.get(cv_id, {}).get(c["critere"], {"statut": "absent", "preuve": None})
                details[cv_id][c["critere"]] = {"critere": c["critere"], **v}

        # 4. Ce que le résumé n'a pas montré, on va le chercher dans le reste du CV : les passages que le RAG
        #    a trouvés pour ce candidat (le CV complet seulement s'il n'y en a aucun). Seuls les critères
        #    « texte » pas encore trouvés, et seulement pour les candidats qui en ont.
        a_completer = [c for c in a_lire
                       if any(details[c["cv_id"]][t["critere"]]["statut"] != "trouve" for t in textes)]
        if a_completer:
            complements, rates = verifier_par_ia(
                textes, a_completer, demander_ia, signaler=signaler,
                texte_de=lambda c: entete_candidat(c) + "\n" + ("\n".join(passages[c["cv_id"]]) or c["texte_complet"]),
                annonce=f"Je cherche le reste dans le CV de {len(a_completer)} candidat(s)")
            non_verifies += rates
            for c in a_completer:
                for t in textes:
                    avant = details[c["cv_id"]][t["critere"]]
                    v = complements.get(c["cv_id"], {}).get(t["critere"])
                    if v and (POINTS[v["statut"]] > POINTS[avant["statut"]]
                              or (v["statut"] == avant["statut"] != "absent" and v.get("preuve") and not avant.get("preuve"))):
                        details[c["cv_id"]][t["critere"]] = {"critere": t["critere"], **v}

    # Le score, calculé par Python
    if par_id:
        signaler("Je calcule les scores et je classe les candidats")
    resultats = []
    for cv_id, cand in par_id.items():
        detail = [details[cv_id][c["critere"]] for c in criteres]
        points = sum(POINTS[d["statut"]] for d in detail)
        if points == 0:
            continue
        fiche, profil = cand["fiche"], cand["profil"]
        resultats.append({
            "cv_id": cv_id,
            "candidat_id": cand["candidat_id"],
            "nom": profil.get("nom") or fiche.get("nom"),
            "prenom": profil.get("prenom") or fiche.get("prenom"),
            "titre": fiche.get("titre"),
            "fiche": {c: fiche.get(c) for c in ("nom", "prenom", "date_naissance", "age", "titre", "localisation",
                                               "telephone", "email", "liens", "experiences", "competences", "formations",
                                               "certifications", "projets", "langues", "autres_informations")},
            "lieu_residence": profil.get("lieu_residence"),
            "age": age_du_candidat(fiche),
            "annees_experience": fiche.get("annees_experience"),
            "liens": fiche.get("liens") or [],
            "valide_par_candidat": fiche.get("valide_par_candidat", False),
            "chemin_stockage": cand["chemin_stockage"],
            "score": round(100 * points / len(criteres)),
            # pour départager les scores égaux : d'abord le métier, puis le lieu, puis le reste
            "ordre": (sum(POINTS[d["statut"]] for d, c in zip(detail, criteres) if c["type"] == "metier"),
                      sum(POINTS[d["statut"]] for d, c in zip(detail, criteres) if c["type"] == "lieu")),
            "nb_trouves": sum(1 for d in detail if d["statut"] == "trouve"),
            "criteres": detail,
        })
    resultats.sort(key=lambda r: (-r["score"], -r["ordre"][0], -r["ordre"][1], -r["nb_trouves"]))
    for r in resultats:
        del r["ordre"]
    return resultats[:NB_RESULTATS], non_verifies


# ─── La recherche complète, avec la base ──────────────────────────────────────

def charger_candidats(supabase) -> list:
    """Les CV actifs et analysés, avec leur fiche et le profil du candidat."""
    cvs = supabase.table("cvs").select("id, candidat_id, chemin_stockage, texte_complet") \
        .eq("actif", True).eq("statut", "analyse").execute().data or []
    if not cvs:
        return []
    fiches = supabase.table("fiches_cv").select("*").in_("cv_id", [c["id"] for c in cvs]).execute().data or []
    profils = supabase.table("profils").select("id, nom, prenom, lieu_residence") \
        .in_("id", list({c["candidat_id"] for c in cvs})).execute().data or []
    fiche_par_cv = {f["cv_id"]: f for f in fiches}
    profil_par_id = {p["id"]: p for p in profils}
    return [{"cv_id": c["id"], "candidat_id": c["candidat_id"], "chemin_stockage": c["chemin_stockage"],
             "texte_complet": c["texte_complet"] or "", "fiche": fiche_par_cv[c["id"]],
             "profil": profil_par_id.get(c["candidat_id"], {})}
            for c in cvs if c["id"] in fiche_par_cv]


def classer_avec_la_base(criteres: list, candidats: list, supabase, demander_ia, signaler=_rien) -> tuple:
    """classer(), avec les villes et la recherche par le sens tirées de la base."""
    lieux = supabase.table("lieux_residence").select("nom, ville").execute().data or []
    villes = {normaliser(l["nom"]): normaliser(l["ville"]) for l in lieux}

    def chercher_passages(vecteur):
        return supabase.rpc("passages_proches", {"vecteur": vecteur, "nombre": NB_PASSAGES_PAR_CRITERE}).execute().data or []
    return classer(criteres, candidats, villes, chercher_passages, demander_ia, signaler)


def avertir(non_verifies: int) -> str | None:
    """Le recruteur est prévenu si l'IA n'a pas pu lire certains CV (service saturé) : rien n'est caché."""
    return (f"{non_verifies} CV n'ont pas pu être vérifiés (service d'IA saturé) : relancez la recherche dans une minute "
            "pour des résultats complets.") if non_verifies else None


def rechercher(messages: list, supabase, demander_ia, signaler=_rien, candidats=None) -> dict:
    """
    La recherche d'un recruteur : rend le message de l'agent, les critères et les candidats classés.
    signaler(texte) annonce chaque étape au moment où elle commence (le site l'affiche sous le sablier).
    """
    signaler("Je lis votre demande")
    criteres, message = decouper_criteres(messages, demander_ia)
    if not criteres:
        return {"message": message or "Je n'ai pas compris ce que vous recherchez. Pouvez-vous reformuler ?",
                "criteres": [], "resultats": [], "avertissement": None}
    if message:
        signaler(message)       # la reformulation de l'agent : ce qu'il a compris
    signaler(f"J'ai compris {len(criteres)} critère(s) : {_liste([c['critere'] for c in criteres])}")
    if candidats is None:
        signaler("Je charge les CV publiés")
        candidats = charger_candidats(supabase)
    signaler(f"{len(candidats)} CV publiés à examiner")
    resultats, non_verifies = classer_avec_la_base(criteres, candidats, supabase, demander_ia, signaler)
    print(f"[RECHERCHE] {len(criteres)} critère(s), {len(candidats)} CV, {len(resultats)} résultat(s), {non_verifies} non vérifié(s)")
    return {"message": message, "criteres": criteres, "resultats": resultats, "avertissement": avertir(non_verifies)}


# ─── L'historique des recherches, qui sert aussi de mémoire ───────────────────

def cle_recherche(texte: str) -> str:
    """La demande sans majuscules, accents, espaces ni ponctuation finale : « Certifié Google. » = « certifie google »."""
    return re.sub(r"[\s.!?;,]+$", "", normaliser(texte))


def date_lisible(horodatage: str) -> str:
    """« 2026-12-07T18:30:12.5+00:00 » → « 07/12/2026 à 18:30:12 » (heure d'Abidjan = heure UTC)."""
    try:
        return datetime.fromisoformat(horodatage).strftime("%d/%m/%Y à %H:%M:%S")
    except (TypeError, ValueError):
        return str(horodatage)


def enregistrer_recherche(supabase, recruteur_id: str, texte: str, statut: str, reponse: dict | None = None,
                          erreur: str | None = None, reprise_de: int | None = None) -> None:
    """Une ligne dans l'historique. Un échec d'écriture ne fait jamais échouer la recherche elle-même."""
    reponse = reponse or {}
    try:
        supabase.table("recherches").insert({
            "recruteur_id": recruteur_id, "texte": texte, "texte_normalise": cle_recherche(texte),
            "message": reponse.get("message"), "criteres": reponse.get("criteres") or [],
            "resultats": reponse.get("resultats") or [], "nb_resultats": len(reponse.get("resultats") or []),
            "statut": statut, "erreur": erreur, "reprise_de": reprise_de,
        }).execute()
    except Exception as e:
        print(f"[HISTORIQUE] enregistrement impossible : {str(e)[:150]}")


def _instant(valeur) -> datetime:
    """Une date de la base (« 2026-12-07T21:09:49.12+00:00 ») en datetime, pour comparer sans se tromper."""
    return datetime.fromisoformat(str(valeur).replace("Z", "+00:00"))


def recherche_precedente(supabase, texte: str) -> dict | None:
    """
    La dernière recherche complète faite avec la même demande, il y a moins de 30 jours (None sinon) :
    au-delà, la recherche est refaite en entier (les règles de l'IA ont pu s'améliorer depuis).
    """
    limite = (datetime.now(timezone.utc) - REPRISE_MAX).isoformat()
    try:
        lignes = supabase.table("recherches").select("id, message, criteres, resultats, cree_le") \
            .eq("texte_normalise", cle_recherche(texte)).eq("statut", "complete").gt("cree_le", limite) \
            .order("cree_le", desc=True).limit(1).execute().data or []
    except Exception as e:
        print(f"[HISTORIQUE] lecture impossible : {str(e)[:150]}")
        return None
    return lignes[0] if lignes else None


def publies_depuis(candidats: list, quand) -> list:
    """Les CV publiés, ou les fiches corrigées par leur candidat, après « quand » (analyse_le est remis à jour)."""
    depuis = _instant(quand)
    return [c for c in candidats if c["fiche"].get("analyse_le") and _instant(c["fiche"]["analyse_le"]) > depuis]


def fusionner(anciens: list, nouveaux: list, criteres: list) -> list:
    """Les anciens résultats et ceux des nouveaux CV, classés ensemble comme dans classer()."""
    types = {c["critere"]: c["type"] for c in criteres}

    def cle(r):
        points = lambda t: sum(POINTS.get(d.get("statut"), 0) for d in r["criteres"] if types.get(d.get("critere")) == t)
        return (-r["score"], -points("metier"), -points("lieu"), -r.get("nb_trouves", 0))
    return sorted(anciens + nouveaux, key=cle)[:NB_RESULTATS]


def rechercher_avec_historique(texte: str, recruteur_id: str, supabase, demander_ia, signaler=_rien) -> dict:
    """La recherche complète : reprise d'un résultat récent si possible, sinon recherche ; toujours enregistrée."""
    try:
        signaler("Je regarde si cette recherche a déjà été faite")
        candidats = charger_candidats(supabase)
        precedente = recherche_precedente(supabase, texte)
        if precedente:
            actifs = {c["cv_id"] for c in candidats}       # un candidat qui a retiré son CV depuis n'apparaît plus
            nouveaux = publies_depuis(candidats, precedente["cree_le"])
            quand = date_lisible(precedente["cree_le"])
            if not nouveaux:
                reponse = {"message": precedente["message"], "criteres": precedente["criteres"],
                           "resultats": [r for r in precedente["resultats"] if r.get("cv_id") in actifs],
                           "avertissement": None, "reprise_du": precedente["cree_le"]}
                signaler(f"Déjà faite le {quand}, et aucun CV publié depuis : je reprends son résultat")
                enregistrer_recherche(supabase, recruteur_id, texte, "complete", reponse, reprise_de=precedente["id"])
                return reponse
            # Des CV sont arrivés (ou ont été corrigés) depuis : on ne lit qu'eux, et on les classe avec les anciens
            signaler(f"Déjà faite le {quand} : je lis seulement les {len(nouveaux)} CV publiés ou corrigés depuis")
            resultats, non_verifies = classer_avec_la_base(precedente["criteres"], nouveaux, supabase, demander_ia, signaler)
            ids_nouveaux = {c["cv_id"] for c in nouveaux}
            anciens = [r for r in precedente["resultats"] if r.get("cv_id") in actifs and r.get("cv_id") not in ids_nouveaux]
            reponse = {"message": precedente["message"], "criteres": precedente["criteres"],
                       "resultats": fusionner(anciens, resultats, precedente["criteres"]),
                       "avertissement": avertir(non_verifies)}
            enregistrer_recherche(supabase, recruteur_id, texte, "incomplete" if non_verifies else "complete",
                                  reponse, reprise_de=precedente["id"])
            return reponse
        signaler("Nouvelle recherche : je vais lire les CV")
        reponse = rechercher([texte], supabase, demander_ia, signaler, candidats=candidats)
        # Un résultat incomplet (IA saturée) ou une demande incomprise est gardé dans l'historique, jamais repris
        statut = "incomprise" if not reponse["criteres"] else ("incomplete" if reponse["avertissement"] else "complete")
        enregistrer_recherche(supabase, recruteur_id, texte, statut, reponse)
        return reponse
    except Exception as erreur:
        enregistrer_recherche(supabase, recruteur_id, texte, "erreur", erreur=str(erreur)[:500])
        raise
