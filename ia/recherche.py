"""
RecrutSmart : la recherche des recruteurs, en langage naturel.

La démarche (simple) :
  1. l'IA comprend la demande du recruteur et la découpe en critères
  2. Python calcule ce qui se calcule, sans IA : les années d'expérience, l'âge, le lieu de résidence
  3. pour tout le reste (le métier, une spécialité, une compétence, une langue, une mission, un loisir…), l'IA lit
     le RÉSUMÉ du CV de chaque candidat : la fiche rangée au dépôt (métier, postes et leurs missions, compétences,
     diplômes, certifications, projets, langues, qualités, loisirs, habitudes…), jamais le CV complet.
     Elle juge AU SENS (« agronome spécialisé dans le cacao » répond à « spécialiste du cacao ») et répond pour
     chaque critère : trouvé, en partie ou non mentionné, avec la phrase exacte comme preuve ;
     Python vérifie que la preuve est bien écrite dans le résumé
     Tant qu'il y a moins de NB_RESUMES_LUS CV, l'IA les lit tous. Au-delà, la recherche par le sens (RAG,
     calcul local sans token) choisit d'abord les résumés les plus proches de la demande.
  4. Python calcule le score : trouvé = 1, en partie = 0,5, non mentionné = 0 (tous les critères comptent pareil)
  5. Le sexe, quand le recruteur le demande : « une femme », « un homme », « une développeuse », « un comptable »
     (le mot femme ou homme d'abord, puis « un » ou « une », puis la forme du métier ; « comptable » seul : aucun).
     Il est lu dans le CV (« Née le », « Né le », « Sexe : F », « Madame »… par Python ; sinon l'IA lit le début du CV :
     un métier ou un adjectif accordé, « Aide-soignante dévouée », « Débrouillard »), jamais deviné d'après le prénom.
       - le CV dit le sexe demandé : le candidat est montré en premier
       - le CV ne dit rien : le candidat est montré À LA SUITE (le critère compte à moitié), et le message le dit
       - le CV dit l'autre sexe : le candidat n'est pas montré
     Sous chaque candidat, le métier s'écrit selon ce que dit son CV : « Développeuse Python », « Développeur Python »,
     ou « Développeur ou développeuse Python » si le CV ne dit rien.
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

NB_RESUMES_LUS = 200           # en dessous, l'IA lit le résumé de tous les CV ; au-delà, le RAG choisit les plus proches
NB_PASSAGES_PAR_CRITERE = 400  # passages proches demandés à la base, pour chaque critère (seulement au-delà de NB_RESUMES_LUS)
LONGUEUR_MAX_CV = 4000         # caractères du résumé envoyés à l'IA pour chaque candidat
CANDIDATS_PAR_APPEL = 8        # résumés lus en un seul appel à l'IA
NB_RESULTATS = 20
REPRISE_MAX = timedelta(days=30)
# Les règles de la recherche ont changé (sexe, métier au féminin) : un résultat plus ancien n'est jamais repris
DEBUT_REGLES = datetime(2026, 12, 21, 19, 0, tzinfo=timezone.utc)   # un résultat de l'historique n'est repris que s'il a moins de 30 jours
TYPES = ("experience_min", "age_min", "age_max", "lieu", "metier", "sexe", "texte")
TYPES_LUS = ("metier", "texte")   # les critères vérifiés par l'IA dans le texte du CV
POINTS = {"trouve": 1.0, "partiel": 0.5, "absent": 0.0}

PROMPT_CRITERES = """Tu aides un recruteur à trouver des candidats dans une base de CV.
Tu reçois sa demande, puis éventuellement ses précisions successives : la dernière est la plus récente.
Écris la liste complète et à jour des critères recherchés : un critère par idée, sans en oublier et sans en inventer.
Pour chaque critère, donne :
- "critere" : le critère en quelques mots, en français courant, avec les mots exacts du recruteur (« dealer », « chieur », « végétarienne »…) : jamais une simple catégorie comme « métier » ou « loisir », jamais le nom du type ;
- "type" : "experience_min" (un nombre minimum d'années d'expérience), "age_min" (un âge minimum), "age_max" (un âge maximum), "lieu" (l'endroit où vit le candidat), "metier" (le métier ou le poste recherché), "sexe" (le recruteur cherche une femme ou un homme, voir plus bas) ou "texte" (tout le reste : compétence, outil, diplôme, langue, loisir, habitude, qualité, religion, alimentation…) ;
- "valeur" : le nombre pour experience_min, age_min et age_max ; la liste des lieux acceptés pour lieu ; "femme" ou "homme" pour sexe ; null pour texte.
Le sexe recherché, dans cet ordre :
  1. le mot « femme » ou « homme » (« une femme comptable », « un homme développeur ») décide ;
  2. sinon « une » ou « un » devant le métier (« une comptable » : femme ; « un comptable » : homme ; « une développeur » : femme) ;
  3. sinon la forme du métier (« développeuse » : femme ; « développeur » : homme).
  Aucun indice (« comptable », « Data Engineer », « quelqu'un qui sait coder ») : pas de critère "sexe".
Pour un critère "metier", "critere" s'écrit au masculin et au féminin (« Développeur ou développeuse Python », « Comptable »),
et "formes" donne les deux formes : {"femme": "Développeuse Python", "homme": "Développeur Python"} (identiques si le métier ne change pas).
Si une précision retire ou remplace un critère, applique-la.
Écris aussi "message" : une phrase courte qui dit au recruteur ce que tu vas rechercher.
Réponds uniquement en JSON : {"criteres": [{"critere": "...", "type": "...", "valeur": null, "formes": null}], "message": "..."}"""

PROMPT_VERIFICATION = """Tu vérifies si des candidats correspondent aux critères d'un recruteur.
Pour chaque candidat, tu reçois le résumé de son CV (métier, postes et missions, compétences, diplômes, certifications, projets, langues, qualités, loisirs, habitudes…). Pour chaque critère, réponds :
- "statut" : "trouve" si le CV dit ce que le critère demande, même avec une nuance (« un peu », « parfois ») ; "partiel" seulement pour un niveau plus faible que demandé (une langue en notions quand on demande « courant ») ou une information qui le laisse supposer sans le dire ; "absent" si le CV n'en parle pas, dit le contraire, ou parle d'autre chose ;
Juge au sens, pas aux mots : une même chose dite autrement compte (« agronome spécialisé dans le cacao » répond à « spécialiste du cacao », « Led a team of 4 engineers » à « a encadré une équipe »), où qu'elle soit dans le résumé (métier, missions, projets, présentation…).
Mais sois strict sur ce qui est demandé : un métier voisin ou du même domaine n'est pas le métier demandé (une aide-soignante n'est pas une infirmière) : "absent".
- "preuve" : la phrase du CV qui justifie ta réponse, recopiée mot pour mot, ou null si le statut est "absent".
- "traduction" : si la preuve n'est pas en français (CV en anglais, en espagnol…), sa traduction en français, courte et fidèle (« Led a team of 4 engineers » → « A dirigé une équipe de 4 ingénieurs ») ; null si la preuve est déjà en français.
- "explication" : pour le recruteur, une courte phrase en français correct qui dit pourquoi (sans deux-points, sans liste), null si le statut est "absent". Commence par le prénom du candidat, tel qu'il est écrit après « Candidat : », sans son nom de famille (« Abdoul Karim », pas « Abdoul Karim Bamba ») (jamais « Il » ou « Elle » : ne devine pas le genre ; sans prénom, « Ce candidat »), et conjugue à la 3e personne, en français correct (« Je ne bois pas d'alcool » → « Ibrahim ne boit **pas d'alcool**. »). Reprends les mots du CV, pas ceux du recruteur (le CV dit « pas d'alcool » et le recruteur « jamais d'alcool » : écris « pas d'alcool »). Termine par un point. La phrase nomme toujours ce qui répond à la recherche, et l'entoure de ** ** : « Uriel a des compétences en **Excel**. », « Mamadou parle **dioula**, sa langue maternelle. », « Ibrahim a le **permis C**. », « Ibrahim joue au **football** le dimanche. » (pas seulement « joue le dimanche »), « Cheffe de cuisine au Restaurant Le Baobab, Ruth encadre une **équipe de 10 cuisiniers**. ». Pas de majuscule au milieu de la phrase, sauf pour un nom propre ou un sigle (« une Équipe » → « une équipe »). Pas de remarque sur ce qui manque (« sans préciser le niveau ») : dis seulement ce que le candidat a. N'ajoute rien que le CV ne dit pas.
Dans une liste (compétences, langues, qualités…), recopie seulement l'élément utile (« Python »), pas toute la liste.
Une langue « parle allemand », « parle anglais » demande de pouvoir s'en servir : un niveau « notions », « débutant », « scolaire » ou A1-A2 est "partiel", jamais "trouve".
Un intitulé de poste seul ne prouve pas une action : « Directrice », « Chef de projet », « Chef d'atelier » laissent supposer qu'on encadre une équipe sans le dire : "partiel". Pour "trouve", il faut une phrase qui dit l'action (« Encadrement de 4 apprentis »). Une équipe chiffrée sous un poste de chef (« Équipe de 10 cuisiniers » sous « Cheffe de cuisine ») dit l'action : "trouve".
Une phrase générale n'est qu'une supposition : « je mange de tout » pour « mange des omelettes », « sportif » pour « joue au football » : "partiel". Une phrase qui cite exactement le critère, même dans une autre partie du CV (« j'aime cuisiner des omelettes » dans les loisirs), est "trouve" : lis tout le CV, loisirs et informations personnelles compris.
Le masculin et le féminin, le singulier et le pluriel d'un même mot comptent pareil : « Végétalien » répond à « végétalienne », « infirmier » à « infirmière ».
Lis le sens exact : une négation (« ne… pas », « pas du tout », « sans ») ou une information opposée contredit le critère, et le statut est alors "absent". Un mot qui ressemble au critère sans avoir le même sens ne compte pas. Ne déduis pas un critère d'une information qui ne le prouve pas : ne pas manger de porc ne dit pas si quelqu'un est végétarien ou non.
Ne déduis JAMAIS une habitude, un comportement ou une opinion de la religion, de l'origine, de l'ethnie, de la situation familiale ou du sexe (« musulman », « témoin de Jéhovah », « adventiste » ne disent pas si quelqu'un boit de l'alcool, mange du porc ou fume) : c'est un préjugé, et le statut est "absent". Seul compte ce que le candidat a écrit sur cette habitude.
Le recruteur peut chercher n'importe quoi, même une information personnelle ou inhabituelle : réponds seulement d'après ce qui est écrit dans le CV.
Ne te fie qu'au CV et n'invente rien.
Réponds uniquement en JSON : {"candidats": [{"cv_id": 0, "criteres": [{"critere": "...", "statut": "...", "preuve": null, "traduction": null, "explication": null}]}]}"""


def normaliser(texte) -> str:
    """Minuscules, sans accents ni espaces en trop : « Yopougon, Abidjan » = « yopougon, abidjan »."""
    texte = unicodedata.normalize("NFD", str(texte or "").lower())
    texte = "".join(c for c in texte if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", texte).strip()


def preuve_ecrite(preuve: str, texte_normalise: str) -> bool:
    """
    La preuve est-elle écrite dans le texte lu ? L'IA ne doit rien inventer, mais elle recopie parfois avec un petit
    écart : une liste raccourcie (« Compétences : QGIS, Excel »), ou le poste et la mission collés ensemble
    (« Pharmacienne titulaire – Gestion d'une équipe de 8 personnes »). Acceptée si :
      - elle est écrite telle quelle, ou
      - chacun de ses morceaux (coupés aux virgules, tirets, deux-points…) est écrit dans le texte, ou
      - au moins 85 % de ses mots importants sont écrits dans le texte.
    """
    p = normaliser(preuve)
    if p in texte_normalise:
        return True
    morceaux = [m.strip(" .;:-–—|()") for m in re.split(r"[,;|]| : | - | – | — |\. | et | chez ", p)]
    morceaux = [m for m in morceaux if m]
    if len(morceaux) > 1 and ":" in morceaux[0]:
        morceaux[0] = morceaux[0].split(":", 1)[1].strip()
    if len(morceaux) > 1 and all(m in texte_normalise for m in morceaux if m):
        return True
    mots = [m for m in re.findall(r"[a-z0-9]+", p) if len(m) > 2 or m.isdigit()]   # les chiffres comptent : 8 ≠ 50
    presents = set(re.findall(r"[a-z0-9]+", texte_normalise))
    return len(mots) >= 3 and sum(m in presents for m in mots) / len(mots) >= 0.85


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
        elif type_critere == "sexe":
            valeur = {"femme": "femme", "feminin": "femme", "f": "femme", "homme": "homme", "masculin": "homme",
                      "m": "homme"}.get(normaliser(valeur))
            if not valeur:
                type_critere = "texte"
        else:
            valeur = None
        nom = str(c["critere"]).strip()
        if type_critere in TYPES_LUS and not _mots_communs(nom, texte):
            nom = messages[-1].strip()      # toujours perdu : on cherche avec les mots mêmes du recruteur
        # Expérience et âge : toujours un nom précis (« Au moins 2 ans d'expérience ») ;
        # lieu : le nom de l'IA, sauf si elle a recopié le nom du type
        if type_critere in ("experience_min", "age_min", "age_max", "sexe") \
                or normaliser(nom).replace(" ", "_") in TYPES or len(nom) < 3:
            nom = nom_lisible(type_critere, valeur) or nom
        critere = {"critere": nom, "type": type_critere, "valeur": valeur}
        formes = c.get("formes")
        if type_critere == "metier" and isinstance(formes, dict) and all(str(formes.get(k) or "").strip() for k in ("femme", "homme")):
            critere["formes"] = {k: str(formes[k]).strip() for k in ("femme", "homme")}   # « Développeuse Python » / « Développeur Python »
        criteres.append(critere)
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
    if type_critere == "sexe":
        return "Une femme" if valeur == "femme" else "Un homme"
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
def _rien(texte: str) -> None:
    """Par défaut, les étapes ne sont annoncées à personne (tests, appels sans site)."""


def avec_rubrique(preuve: str, texte: str) -> str:
    """« Python » trouvé dans la ligne « Compétences : … » du résumé devient « Compétences : Python » (plus clair)."""
    for ligne in texte.split("\n"):
        rubrique, _, contenu = ligne.partition(" : ")
        if contenu and normaliser(preuve) in normaliser(contenu) and not normaliser(preuve).startswith(normaliser(rubrique)):
            # seulement pour les listes (compétences, langues…) : une mission ou une présentation se lit seule
            return preuve if rubrique in ("Poste", "Candidat", "Présentation") else f"{rubrique} : {preuve}"
    return preuve


def entete_candidat(candidat: dict) -> str:
    """« Candidat : Awa Doumbia, Directrice des ressources humaines » : l'IA commence ses phrases par ce prénom (seulement le prénom, pas le nom)."""
    fiche, profil = candidat.get("fiche") or {}, candidat.get("profil") or {}
    # le prénom du profil d'abord : c'est celui affiché au recruteur (« Uriel », pas « Ange » si le CV dit « Ange Uriel »)
    nom = " ".join(x for x in (profil.get("prenom") or fiche.get("prenom"), profil.get("nom") or fiche.get("nom")) if x)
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
    for e in fiche.get("experiences") or []:      # chaque poste, avec ses missions (« Encadrement de 4 apprentis »)
        if isinstance(e, dict) and e.get("poste"):
            ligne = "Poste : " + ", ".join(str(e[c]) for c in ("poste", "entreprise", "periode") if e.get(c))
            missions = [str(m) for m in e.get("missions") or [] if m]
            lignes.append(ligne + (f". Missions : {' ; '.join(missions)}" if missions else ""))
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
    faits = 0
    while groupes:
        groupe = groupes.pop(0)
        if annonce and not faits:      # l'étape annoncée une seule fois au site, sans décompte des CV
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
                traduction = str(v.get("traduction") or "").strip(" «»\"") or None
                if traduction and re.sub(r"[^a-z0-9]", "", normaliser(traduction)) == re.sub(r"[^a-z0-9]", "", normaliser(preuve)):
                    traduction = None      # preuve déjà en français : la « traduction » serait une simple copie
                if statut != "absent" and (not preuve or not preuve_ecrite(preuve, textes_cv[cv_id])):
                    print(f"[PREUVE REFUSÉE] CV {cv_id}, « {v['critere']} » : {preuve!r}")
                    statut, preuve, explication = ("partiel" if statut == "trouve" else "absent"), None, None
                elif preuve:      # « Excel » → « Compétences : Excel », même trouvé dans le reste du CV
                    preuve = avec_rubrique(preuve, fiche_resume(next(c for c in groupe if c["cv_id"] == cv_id)))
                resultats.setdefault(cv_id, {})[v["critere"]] = {"statut": statut, "preuve": preuve,
                                                                "explication": explication if statut != "absent" else None,
                                                                "traduction": traduction if preuve else None}
        # Un candidat oublié par l'IA dans sa réponse lui est redemandé une fois
        oublies = [c for c in groupe if c["cv_id"] not in resultats]
        if oublies and not deja_redemande:
            deja_redemande = True
            groupes.append(oublies)
    return resultats, len(rates - set(resultats))


# ─── Le sexe, seulement s'il est écrit dans le CV ─────────────────────────────

CONSIGNE_SEXE = """
Ici, le seul critère est le sexe du candidat (« Une femme » ou « Un homme »). Tu lis le début de son CV.
Le CV dit le sexe s'il l'écrit : une civilité (Mme, Madame, M., Monsieur), « née » ou « né » pour sa naissance,
« Sexe : F », ou un mot qui désigne le candidat LUI-MÊME accordé au féminin ou au masculin : son métier (« Aide-soignante »,
« Cheffe cuisinière », « Pharmacienne ») ou un adjectif sur lui (« dévouée », « organisée », « débrouillard », « ponctuel »).
Un mot écrit pareil au féminin et au masculin (« comptable », « architecte », « honnête », « Data Engineer ») ne dit rien.
Le prénom ne compte JAMAIS : tu ne devines pas le sexe d'après un prénom.
"statut" : "trouve" si le CV dit le sexe demandé ; "absent" sinon. "preuve" : le mot (ou les quelques mots) qui disent le sexe,
recopiés tels quels, MÊME si c'est l'autre sexe (« Né le » pour « Une femme » : statut "absent", preuve "Né le") ;
null si le CV ne dit rien. "explication" : null."""


def sexe_ecrit(texte: str) -> tuple:
    """(« femme » ou « homme », preuve) si le CV l'écrit clairement (naissance, « Sexe : », civilité en tête) ; sinon (None, None)."""
    m = re.search(r"\b(sexe|genre)\s*:\s*(féminin|feminin|femme|f|masculin|homme|m)\b", texte, re.I)
    if m:
        return ("femme" if m.group(2).lower()[0] == "f" else "homme"), m.group(0)
    m = re.search(r"\b(née|né)\s+(le|en|à)\b(\s*\d[\d/.\-]*\d)?", texte, re.I)   # « Née le 03/09/1988 »
    if m:
        return ("femme" if m.group(1).lower() == "née" else "homme"), m.group(0)
    m = re.search(r"(?<![\w.])(madame|mademoiselle|mme|mlle|monsieur|m\.)\s+[A-ZÀ-Ý]", texte[:300])
    if m:
        return ("homme" if m.group(1).lower() in ("monsieur", "m.") else "femme"), m.group(0)[:-2].strip()
    return None, None


def debut_cv(candidat: dict) -> str:
    """Le début du CV (où sont l'identité, le métier, le profil) : c'est là que se dit le sexe, quand il est écrit."""
    titre = (candidat.get("fiche") or {}).get("titre")
    return (f"Métier : {titre}\n" if titre else "") + (candidat.get("texte_complet") or "")[:1500]


def verifier_sexe(critere: dict, candidats: list, demander_ia, signaler=_rien) -> tuple:
    """
    Le sexe de chaque candidat, d'après son CV seulement → ({cv_id: détail}, non vérifiés).
    statut : "trouve" (le CV dit le sexe demandé), "partiel" (le CV ne dit rien : montré à la suite),
    "absent" (le CV dit l'autre sexe : pas montré). "sexe" : celui que dit le CV, ou None.
    """
    voulu, details, a_lire = critere["valeur"], {}, []
    autre = "homme" if voulu == "femme" else "femme"
    for c in candidats:
        sexe, preuve = sexe_ecrit(c.get("texte_complet") or "")
        if sexe:
            details[c["cv_id"]] = {"critere": critere["critere"], "statut": "trouve" if sexe == voulu else "absent",
                                   "preuve": preuve, "sexe": sexe, "explication": None, "traduction": None}
        else:
            a_lire.append(c)
    rates = 0
    if a_lire:
        verifies, rates = verifier_par_ia([critere], a_lire, demander_ia, texte_de=debut_cv, consigne=CONSIGNE_SEXE,
                                          signaler=signaler)
        for c in a_lire:
            v = verifies.get(c["cv_id"], {}).get(critere["critere"], {})
            preuve = v.get("preuve")
            if preuve and not preuve_ecrite(preuve, normaliser(debut_cv(c))):
                preuve = None          # une preuve qui n'est pas dans le CV ne compte pas
            if v.get("statut") == "trouve" and preuve:
                sexe = voulu
            elif v.get("statut") == "absent" and preuve:
                sexe = autre
            else:
                sexe = None
            details[c["cv_id"]] = {"critere": critere["critere"], "preuve": preuve if sexe else None, "sexe": sexe,
                                   "statut": "trouve" if sexe == voulu else ("absent" if sexe else "partiel"),
                                   "explication": None if sexe else "Le CV ne dit pas s'il s'agit d'une femme ou d'un homme.",
                                   "traduction": None}
    return details, rates


def classer(criteres: list, candidats: list, villes: dict, chercher_passages, demander_ia, signaler=_rien) -> tuple:
    """
    Classe les candidats selon les critères. Rend (les candidats qui remplissent au moins un critère,
    le nombre de candidats que l'IA n'a pas pu vérifier, le nombre de candidats montrés à la suite parce que leur CV
    ne dit pas leur sexe, quand le recruteur l'a demandé).
    chercher_passages(vecteur) → [{cv_id, contenu, similarite}] : la recherche par le sens (seulement s'il y a beaucoup de CV).
    """
    par_id = {c["cv_id"]: c for c in candidats}
    non_verifies = 0
    sexe = next((c for c in criteres if c["type"] == "sexe"), None)
    criteres_sexe = [c for c in criteres if c["type"] == "sexe"]
    criteres = [c for c in criteres if c["type"] != "sexe"]   # le sexe filtre ; il ne compte pas dans le score
    calcules = [c for c in criteres if c["type"] not in TYPES_LUS]
    lus = [c for c in criteres if c["type"] in TYPES_LUS]

    # 0. Le sexe (s'il est demandé) : ceux dont le CV dit l'autre sexe sont retirés ; ceux dont le CV ne dit rien restent
    sexes = {}
    if sexe and par_id:
        signaler("Lecture du sexe écrit dans les CV")
        sexes, rates = verifier_sexe(sexe, list(par_id.values()), demander_ia, signaler)
        non_verifies += rates
        par_id = {cv_id: c for cv_id, c in par_id.items() if sexes[cv_id]["statut"] != "absent"}   # l'autre sexe : retiré

    # 1. Ce qui se calcule (Python, sans IA) : expérience, âge, lieu
    if calcules and par_id:
        signaler("Calcul de l'âge, de l'expérience et du lieu")
    details = {cv_id: {c["critere"]: verifier_par_calcul(c, cand, villes) for c in calcules}
               for cv_id, cand in par_id.items()}

    # 2. Tout le reste : l'IA lit le résumé du CV et juge au sens
    if lus and par_id:
        a_lire = list(par_id.values())
        if len(a_lire) > NB_RESUMES_LUS:
            # Beaucoup de CV : la recherche par le sens (sans token) choisit les résumés les plus proches de la demande
            signaler("Choix des CV les plus proches")
            proximite = {cv_id: 0.0 for cv_id in par_id}
            for critere, vecteur in zip(lus, calculer_embeddings([c["critere"] for c in lus])):
                meilleure = {}
                for ligne in chercher_passages(vecteur):
                    if ligne["cv_id"] in par_id:
                        meilleure[ligne["cv_id"]] = max(meilleure.get(ligne["cv_id"], 0.0), float(ligne["similarite"]))
                for cv_id, cand in par_id.items():
                    proximite[cv_id] += meilleure.get(cv_id, 0.0) + mots_presents(critere["critere"], fiche_resume(cand))

            def promesse(cv_id):
                return sum(POINTS[d["statut"]] for d in details[cv_id].values()) + proximite[cv_id]
            a_lire = sorted(a_lire, key=lambda c: -promesse(c["cv_id"]))[:NB_RESUMES_LUS]
        verifies, rates = verifier_par_ia(lus, a_lire, demander_ia, signaler=signaler,
                                          annonce="Lecture des CV")
        non_verifies += rates
        for cv_id in details:
            for c in lus:
                v = verifies.get(cv_id, {}).get(c["critere"], {"statut": "absent", "preuve": None})
                details[cv_id][c["critere"]] = {"critere": c["critere"], **v}

    # Le score, calculé par Python
    if par_id:
        signaler("Classement des candidats")
    resultats = []
    for cv_id, cand in par_id.items():
        detail = [details[cv_id][c["critere"]] for c in criteres]
        points = sum(POINTS[d["statut"]] for d in detail)
        if points == 0 and criteres:
            continue
        # Le métier écrit selon le sexe que dit le CV (« Développeuse Python ») ; sans rien, les deux formes
        sexe_cv = sexes.get(cv_id, {}).get("sexe")
        detail = [{**d, "libelle": c["formes"][sexe_cv]} if sexe_cv and c.get("formes") else d
                  for d, c in zip(detail, criteres)]
        avec_sexe = [sexes[cv_id] for _ in criteres_sexe] + detail   # le sexe, avec sa preuve, en premier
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
            # le sexe (toujours trouvé ici, puisqu'il filtre) compte comme un critère rempli
            "score": round(100 * (points + sum(POINTS[sexes[cv_id]["statut"]] for _ in criteres_sexe))
                           / (len(criteres) + len(criteres_sexe))),
            # pour départager les scores égaux : d'abord le métier, puis le lieu, puis le reste
            # pour départager : d'abord le sexe trouvé dans le CV, puis le métier, puis le lieu, puis le reste
            "ordre": (sum(POINTS[sexes[cv_id]["statut"]] for _ in criteres_sexe),
                      sum(POINTS[d["statut"]] for d, c in zip(detail, criteres) if c["type"] == "metier"),
                      sum(POINTS[d["statut"]] for d, c in zip(detail, criteres) if c["type"] == "lieu")),
            "nb_trouves": sum(1 for d in avec_sexe if d["statut"] == "trouve"),
            "criteres": avec_sexe,
        })
    # ceux dont le CV dit le sexe demandé d'abord, puis ceux dont le CV ne dit rien (« à la suite »)
    resultats.sort(key=lambda r: (-r["ordre"][0], -r["score"], -r["ordre"][1], -r["ordre"][2], -r["nb_trouves"]))
    non_precises = sum(1 for r in resultats[:NB_RESULTATS] if r["criteres"] and r["criteres"][0].get("sexe", 0) is None)
    for r in resultats:
        del r["ordre"]
    return resultats[:NB_RESULTATS], non_verifies, non_precises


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


def note_sexe(criteres: list, non_precises: int) -> str:
    """« 2 candidats sont montrés à la suite : leur CV ne dit pas s'il s'agit d'une femme ou d'un homme. »"""
    if not non_precises or not any(c["type"] == "sexe" for c in criteres):
        return ""
    if non_precises == 1:
        return " 1 candidat est montré à la suite : son CV ne dit pas s'il s'agit d'une femme ou d'un homme."
    return f" {non_precises} candidats sont montrés à la suite : leur CV ne dit pas s'il s'agit d'une femme ou d'un homme."


def avertir(non_verifies: int) -> str | None:
    """Le recruteur est prévenu si l'IA n'a pas pu lire certains CV (service saturé) : rien n'est caché."""
    return (f"{non_verifies} CV n'ont pas pu être vérifiés (service d'IA saturé) : relancez la recherche dans une minute "
            "pour des résultats complets.") if non_verifies else None


def rechercher(messages: list, supabase, demander_ia, signaler=_rien, candidats=None) -> dict:
    """
    La recherche d'un recruteur : rend le message de l'agent, les critères et les candidats classés.
    signaler(texte) annonce chaque étape au moment où elle commence (le site l'affiche sous le sablier).
    """
    signaler("Lecture de votre demande")
    criteres, message = decouper_criteres(messages, demander_ia)
    if not criteres:
        return {"message": message or "Je n'ai pas compris ce que vous recherchez. Pouvez-vous reformuler ?",
                "criteres": [], "resultats": [], "avertissement": None}
    if candidats is None:
        signaler("Chargement des CV")
        candidats = charger_candidats(supabase)
    resultats, non_verifies, non_precises = classer_avec_la_base(criteres, candidats, supabase, demander_ia, signaler)
    print(f"[RECHERCHE] {len(criteres)} critère(s), {len(candidats)} CV, {len(resultats)} résultat(s), {non_verifies} non vérifié(s)")
    return {"message": message + note_sexe(criteres, non_precises), "criteres": criteres, "resultats": resultats,
            "avertissement": avertir(non_verifies)}


# ─── L'historique des recherches, qui sert aussi de mémoire ───────────────────

def cle_recherche(texte: str) -> str:
    """La demande sans majuscules, accents, espaces ni ponctuation finale : « Certifié Google. » = « certifie google »."""
    return re.sub(r"[\s.!?;,]+$", "", normaliser(texte))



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
    limite = max(datetime.now(timezone.utc) - REPRISE_MAX, DEBUT_REGLES).isoformat()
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
        return (-points("sexe"), -r["score"], -points("metier"), -points("lieu"), -r.get("nb_trouves", 0))
    return sorted(anciens + nouveaux, key=cle)[:NB_RESULTATS]


def rechercher_avec_historique(texte: str, recruteur_id: str, supabase, demander_ia, signaler=_rien) -> dict:
    """La recherche complète : reprise d'un résultat récent si possible, sinon recherche ; toujours enregistrée."""
    try:
        signaler("Recherche dans l'historique")
        candidats = charger_candidats(supabase)
        precedente = recherche_precedente(supabase, texte)
        if precedente:
            actifs = {c["cv_id"] for c in candidats}       # un candidat qui a retiré son CV depuis n'apparaît plus
            nouveaux = publies_depuis(candidats, precedente["cree_le"])
            if not nouveaux:
                reponse = {"message": precedente["message"], "criteres": precedente["criteres"],
                           "resultats": [r for r in precedente["resultats"] if r.get("cv_id") in actifs],
                           "avertissement": None, "reprise_du": precedente["cree_le"]}
                enregistrer_recherche(supabase, recruteur_id, texte, "complete", reponse, reprise_de=precedente["id"])
                return reponse
            # Des CV sont arrivés (ou ont été corrigés) depuis : on ne lit qu'eux, et on les classe avec les anciens
            resultats, non_verifies, _ = classer_avec_la_base(precedente["criteres"], nouveaux, supabase, demander_ia, signaler)
            ids_nouveaux = {c["cv_id"] for c in nouveaux}
            anciens = [r for r in precedente["resultats"] if r.get("cv_id") in actifs and r.get("cv_id") not in ids_nouveaux]
            reponse = {"message": precedente["message"], "criteres": precedente["criteres"],
                       "resultats": fusionner(anciens, resultats, precedente["criteres"]),
                       "avertissement": avertir(non_verifies)}
            enregistrer_recherche(supabase, recruteur_id, texte, "incomplete" if non_verifies else "complete",
                                  reponse, reprise_de=precedente["id"])
            return reponse
        reponse = rechercher([texte], supabase, demander_ia, signaler, candidats=candidats)
        # Un résultat incomplet (IA saturée) ou une demande incomprise est gardé dans l'historique, jamais repris
        statut = "incomprise" if not reponse["criteres"] else ("incomplete" if reponse["avertissement"] else "complete")
        enregistrer_recherche(supabase, recruteur_id, texte, statut, reponse)
        return reponse
    except Exception as erreur:
        enregistrer_recherche(supabase, recruteur_id, texte, "erreur", erreur=str(erreur)[:500])
        raise
