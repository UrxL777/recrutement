"""
RecrutSmart : l'analyse d'un CV, en deux temps. Rien n'est enregistré tant que le candidat n'a pas publié.

1. PRÉPARER (route /preparer-cv) : rien n'est écrit en base
     - le site a extrait le texte du CV (JavaScript) et l'envoie
     - l'IA lit le texte brut et range tout ce qu'il contient : identité, métier, expériences,
       compétences, formations, certifications, projets, langues (chacun dans sa colonne),
       puis le « surplus » par rubrique dans autres_informations (qualités, loisirs, habitudes…)
     - pour chaque poste, ses missions (« Encadrement de 4 apprentis ») : le résumé lu par la recherche contient ainsi
       tout ce qui est utile, et le CV complet n'est plus jamais relu
     - Python vérifie ce qui doit être exact : liens, e-mail, téléphone, dates, âge ; il CALCULE les années d'expérience ;
       il retire toute compétence, formation, certification, projet ou langue qui n'est pas écrit dans le CV
     - dans le même appel, l'IA écrit le RÉSUMÉ du CV en quelques phrases (métier, poste actuel, compétences,
       diplômes, langues, loisirs et autres informations) : c'est ce que le candidat voit en premier
     - la fiche est rendue au site, qui affiche le résumé ; « Voir le détail / corriger » montre la fiche complète
       et permet au candidat de corriger ou compléter le résumé avec ses propres phrases
2. PUBLIER (route /publier-cv) : le candidat a cliqué sur « Publier mon CV »
     - Python refait tous ses contrôles à partir du texte du CV (rien n'est pris tel quel du site)
     - l'ancien CV du candidat est entièrement supprimé (fichier, fiche, passages)
     - la fiche est enregistrée ; le texte est découpé en passages avec leurs embeddings (recherche par le sens)
     - le CV devient actif : les recruteurs peuvent le trouver
"""
import re
import unicodedata
from datetime import date, datetime, timezone

from fastembed import TextEmbedding

# Le modèle d'embeddings : il comprend le français et produit 384 nombres par passage
NOM_MODELE_EMBEDDINGS = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
_modele_embeddings = None

MODELE_ANALYSE = "openai/gpt-oss-120b"   # le grand modèle : plus précis sur les mises en page compliquées
LONGUEUR_MIN_TEXTE = 50       # en dessous, le CV est considéré comme vide (PDF scanné, par exemple)
LONGUEUR_MAX_TEXTE = 15000    # au-delà, la fin du texte n'est pas envoyée à l'IA (limite de tokens)
TAILLE_PASSAGE = 500          # nombre de caractères visé pour chaque passage

PROMPT_FICHE = """Tu lis le texte brut d'un CV, extrait d'un fichier PDF ou Word. La mise en page est perdue : les colonnes se suivent, et des éléments écrits à droite ou en petit (dates, outils) peuvent être regroupés ailleurs dans le texte, souvent au début.
Les dates regroupées à part appartiennent, dans l'ordre où elles apparaissent, aux expériences puis aux formations, dans l'ordre où celles-ci apparaissent : rattache chaque date à son élément d'après cet ordre et le sens (une date « en cours » va à un élément en cours ; une date marquée « en cours » ou « (en cours) » appartient à une formation ou à un poste en cours, jamais à un poste terminé).
S'il y a moins de dates que d'éléments, certains éléments n'ont pas de date : laisse-les sans date (null) plutôt que de leur donner la date d'un autre élément. Compte les dates : chacune ne sert qu'une fois.
Le titre d'une partie peut être séparé de son contenu : une liste de mots isolés, souvent à la fin du texte (qualités, atouts, loisirs…), appartient à la partie dont le titre est resté vide plus haut ; ne la laisse pas de côté.
Chaque CV est écrit différemment : comprends chaque partie d'après son contenu, quel que soit son titre (« domaine », « métier », « atouts », « savoir-être »…).
Écris tout en français, SAUF ce qui se recopie avec les mots du CV (missions, compétences, intitulés, présentation) : garde-le tel qu'il est écrit, dans la langue du CV, sans le traduire (Python vérifie ensuite qu'il est bien écrit dans le CV).

Règles :
- N'invente rien et ne devine rien : seulement ce qui est écrit dans le CV. Une information absente vaut null ou une liste vide.
- N'oublie rien : chaque information du CV doit se retrouver dans la fiche, à sa place.
- "nom" : le nom de famille ; "prenom" : tous les prénoms, tels qu'ils sont écrits.
- "titre" : le domaine ou le métier écrit en tête du CV, avec les mots du CV, mais SANS les mots qui disent seulement où en est le candidat (apprenant, étudiant, stagiaire, élève, en formation, aspirant, futur) : « APPRENANT DATA, IA & DÉVELOPPEMENT WEB » → « Data, IA & Développement web ». N'ajoute aucun mot. Seulement si le CV n'a aucun intitulé, déduis le domaine de l'ensemble du CV.
- "date_naissance" au format AAAA-MM-JJ, seulement si elle est écrite. "age" : un nombre, seulement si l'âge est écrit (« 25 ans »).
- "experiences" : les emplois et les stages. "debut" et "fin" au format AAAA-MM, ou AAAA si le mois n'est pas écrit ; "fin" vaut "aujourd'hui" pour un poste en cours, null si elle n'est pas écrite. "periode" : la période recopiée telle qu'elle est écrite, ou null. "missions" : TOUTES les tâches et réalisations écrites sous ce poste, une par élément, recopiées mot pour mot DANS LA LANGUE DU CV, sans les traduire (« Encadrement de 4 apprentis », « Led a team of 4 engineers ») ; liste vide s'il n'y en a pas.
- "competences" : tous les langages, outils, logiciels et savoir-faire cités n'importe où dans le CV (y compris dans les expériences et les projets), chacun une seule fois, recopié avec les mots du CV (« Power BI », « gestion de stock »). Pas les qualités humaines (elles vont dans autres_informations).
  Écris chaque compétence avec une minuscule au début, même si le CV met une majuscule (« Soudure » → « soudure », « Gestion de flotte » → « gestion de flotte »), SAUF les noms propres, qui gardent leurs majuscules : logiciels, langages, marques, sigles (« Excel », « Python », « SYDAM World », « HACCP », « AutoCAD »).
- "formations" : les diplômes, études et formations suivies (y compris en cours). "intitule" : le diplôme ou la formation avec les mots du CV ; "etablissement" : l'école, l'université ou le centre ; "periode" : les dates recopiées telles qu'elles sont écrites, ou « en cours », ou null.
- "certifications" : les certificats et attestations obtenus. "intitule", "organisme", "periode" comme pour les formations.
- "projets" : les projets réalisés (personnels, scolaires ou professionnels). "titre" : le nom du projet avec les mots du CV ; "description" : une phrase courte, seulement ce que dit le CV ; "outils" : les outils cités pour ce projet.
- "langues" : chaque langue parlée, avec son niveau tel qu'il est écrit (ou null).
- "autres_informations" : tout le reste du CV, par rubrique, dans cet ordre quand elles existent : qualités, centres d'intérêt et loisirs, puis tout ce qui reste (disponibilité, permis, situation familiale, habitudes, alimentation, religion, et toute autre information). Ne crée une rubrique que si le CV en parle.
  Si le CV a une phrase de présentation (profil, à propos, objectif), mets-la en premier, dans une rubrique « Présentation », recopiée telle qu'elle est écrite.
  "titre" : le nom court de la rubrique, en français, même si le CV utilise un autre mot (« Qualités » pour soft skills ou savoir-être, « Centres d'intérêt » pour hobbies ou loisirs, « Permis », « Alimentation », « Religion », « Disponibilité »…) ; "contenu" : une seule ligne, les éléments séparés par des virgules, sans point final.
  Ne répète pas ici ce qui a déjà sa place (nom, métier, contact, liens, expériences, compétences, formations, certifications, projets, langues).
- "resume" : le résumé du CV que verra le candidat, en 4 à 7 phrases simples et correctes, en français, à la 3e personne, avec le prénom du candidat (« Ruth est cuisinière à Abidjan. » ; jamais « Il » ou « Elle » : ne devine pas le genre ; sans prénom, « Ce candidat »). Le genre ou la nationalité seulement si le candidat les a écrits. Dans cet ordre : le métier et la ville ; le poste actuel ou le dernier (entreprise et depuis quand), sans détailler les autres expériences ; TOUTES les compétences ; TOUS les diplômes, formations et certifications ; les langues ; les qualités, les loisirs et toutes les autres informations (habitudes, alimentation, religion, permis…). Pas l'âge, pas le nombre d'années d'expérience (ils sont calculés et affichés à part), pas de projets, pas de contact. Aucun titre, aucune liste, aucun emoji. Seulement ce qui est écrit dans le CV.

Réponds uniquement en JSON :
{"nom": texte ou null, "prenom": texte ou null, "date_naissance": texte ou null, "age": nombre ou null,
 "email": texte ou null, "telephone": texte ou null, "localisation": texte ou null, "titre": texte ou null,
 "experiences": [{"poste": texte, "entreprise": texte ou null, "debut": texte ou null, "fin": texte ou null, "periode": texte ou null, "missions": [texte]}],
 "competences": [texte],
 "formations": [{"intitule": texte, "etablissement": texte ou null, "periode": texte ou null}],
 "certifications": [{"intitule": texte, "organisme": texte ou null, "periode": texte ou null}],
 "projets": [{"titre": texte, "description": texte ou null, "outils": [texte]}],
 "langues": [{"langue": texte, "niveau": texte ou null}],
 "autres_informations": [{"titre": texte, "contenu": texte}],
 "resume": texte}"""


# ─── Les contrôles Python ─────────────────────────────────────────────────────

MOTIF_LIEN = re.compile(
    r"(?:https?://|www\.)[^\s,;()<>\"'|]+"
    r"|(?<![@\w.\-/])(?:[\w-]+\.)+(?:com|net|org|io|dev|app|ci|fr|me|site|tech|info)(?:/[^\s,;()<>\"'|]*)?",
    re.IGNORECASE,
)
MOTIF_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
MOTIF_TELEPHONE = re.compile(r"\+?\d[\d\s.\-()]{6,}\d")


def _chiffres(texte: str) -> str:
    return re.sub(r"\D", "", texte or "")


def liens_du_cv(texte: str) -> list:
    """Les liens écrits dans le CV (trouvés par Python, jamais inventés), avec leur type."""
    liens, vus = [], set()
    # les adresses e-mail sont retirées d'abord : « junior.kra.dev@gmail.com » n'est pas le site « junior.kra.dev »
    # une adresse coupée en fin de ligne (« prisca-assi- » puis « architecte.com ») est recollée
    texte = re.sub(r"(\w)-\s*\n\s*(?=[\w-]+\.)", r"\1-", texte)
    for brut in MOTIF_LIEN.findall(MOTIF_EMAIL.sub(" ", texte)):
        url = brut.rstrip(".,;:!?")
        cle = re.sub(r"^(https?://)?(www\.)?", "", url.lower()).rstrip("/")
        if cle in vus:
            continue
        vus.add(cle)
        if "github.com" in cle:
            type_lien = "github"
        elif "gitlab.com" in cle:
            type_lien = "gitlab"
        elif "linkedin.com" in cle:
            type_lien = "linkedin"
        else:
            type_lien = "site"
        liens.append({"type": type_lien, "url": url if url.lower().startswith("http") else "https://" + url})
    return liens


def email_du_cv(propose: str | None, texte: str) -> str | None:
    """L'e-mail de l'IA s'il est écrit dans le CV, sinon le premier e-mail trouvé par Python."""
    trouves = MOTIF_EMAIL.findall(texte)
    if propose and propose.lower() in texte.lower():
        return propose
    return trouves[0] if trouves else None


def _ressemble_a_des_annees(numero: str) -> bool:
    """« 2019 - 2022 » ou « 2000 2022 » : des années, pas un numéro de téléphone."""
    groupes = re.findall(r"\d+", numero)
    return all(len(g) == 4 and 1950 <= int(g) <= 2100 for g in groupes)


def telephone_du_cv(propose: str | None, texte: str) -> str | None:
    """
    TOUS les numéros de téléphone écrits dans le CV, trouvés par Python (jamais inventés), séparés par « / ».
    """
    numeros, vus = [], set()
    # dans l'ordre du CV ; le numéro de l'IA ne sert que si Python n'en trouve aucun (écriture inhabituelle)
    candidats = MOTIF_TELEPHONE.findall(texte) or ([propose] if propose and _chiffres(propose) in _chiffres(texte) else [])
    for numero in candidats:
        chiffres = _chiffres(numero)
        if not 8 <= len(chiffres) <= 15 or _ressemble_a_des_annees(numero):
            continue
        # le même numéro écrit deux fois (avec ou sans +225) n'est gardé qu'une fois
        if any(chiffres.endswith(v) or v.endswith(chiffres) for v in vus):
            continue
        vus.add(chiffres)
        numeros.append(numero.strip())
    return " / ".join(numeros) or None


STATUTS = r"(?:apprenante?|[ée]tudiante?|stagiaire|[ée]l[èe]ve|aspirante?|future?|en\s+formation)"
ACRONYMES = {"IA", "AI", "BI", "IT", "RH", "UX", "UI", "QA", "SQL", "PHP", "BTP", "QHSE", "HSE", "CRM", "ERP", "SEO", "IOS", "API", "DEVOPS"}


def domaine_du_cv(titre: str | None) -> str | None:
    """
    Le domaine du candidat, tiré de l'intitulé du CV : les mots de statut sont retirés
    (« APPRENANT DATA, IA & DÉVELOPPEMENT WEB » → « Data, IA & Développement web »), aucun mot n'est ajouté.
    """
    t = _texte(titre)
    if not t:
        return None
    # « Apprenant », « Étudiant en », « Stagiaire : »… au début de l'intitulé
    t = re.sub(rf"^(?:\s*{STATUTS}\b\s*(?:en|de|d['’]|:|-|–)?\s*)+", "", t, flags=re.IGNORECASE).strip(" ,;:-–") or t
    if t.isupper():   # tout en majuscules : remis en forme, en gardant les sigles (IA, BI, SQL…)
        mots = [m if m.strip(",;:&/()") in ACRONYMES else m.lower() for m in t.split()]
        t = " ".join(mots)
        # une majuscule au début de chaque partie (« data, IA & développement web » → « Data, IA & Développement web »)
        t = re.sub(r"(^|[,&/]\s*)([a-zà-ÿ])", lambda m: m.group(1) + m.group(2).upper(), t)
    return t


def _mois(valeur, texte: str, aujourd_hui: date) -> int | None:
    """« 2022-03 » ou « 2022 » → numéro de mois ; « aujourd'hui » → ce mois-ci. None si absent du CV."""
    if valeur is None:
        return None
    v = str(valeur).strip().lower()
    if v in ("aujourd'hui", "aujourd’hui", "present", "présent", "en cours", "actuel"):
        return aujourd_hui.year * 12 + aujourd_hui.month - 1
    m = re.match(r"^(\d{4})(?:-(\d{1,2}))?", v)
    if not m or m.group(1) not in texte:      # une année qui n'est pas dans le CV est refusée
        return None
    annee, mois = int(m.group(1)), int(m.group(2) or 1)
    if not (1950 <= annee <= aujourd_hui.year) or not (1 <= mois <= 12):
        return None
    return annee * 12 + mois - 1


def annees_experience(experiences: list, texte: str, aujourd_hui: date | None = None) -> float | None:
    """
    Calculées par Python à partir des dates des expériences.
    Les périodes qui se chevauchent ne sont comptées qu'une fois. None si aucune date n'est utilisable.
    """
    aujourd_hui = aujourd_hui or date.today()
    periodes = []
    for exp in experiences:
        debut = _mois(exp.get("debut"), texte, aujourd_hui)
        fin = _mois(exp.get("fin"), texte, aujourd_hui) if exp.get("fin") else debut
        if debut is not None and fin is not None and fin >= debut:
            periodes.append((debut, fin + 1))      # +1 : le mois de fin est compté
    if not periodes:
        return None
    periodes.sort()
    total, (debut_cours, fin_cours) = 0, periodes[0]
    for debut, fin in periodes[1:]:
        if debut <= fin_cours:                     # chevauchement : on prolonge la période en cours
            fin_cours = max(fin_cours, fin)
        else:
            total += fin_cours - debut_cours
            debut_cours, fin_cours = debut, fin
    total += fin_cours - debut_cours
    return round(total / 12, 2)


def date_naissance_du_cv(proposee: str | None, texte: str) -> str | None:
    """Gardée seulement si c'est une vraie date, écrite dans le CV, et plausible (16 à 80 ans)."""
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", str(proposee or "").strip())
    if not m or m.group(1) not in texte:
        return None
    try:
        naissance = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None
    age = (date.today() - naissance).days / 365.25
    return naissance.isoformat() if 16 <= age <= 80 else None


def age_du_cv(propose, texte: str) -> int | None:
    """L'âge, gardé seulement s'il est écrit dans le CV (« 25 ans », jamais « 3 ans d'expérience ») et plausible."""
    try:
        age = int(propose)
    except (TypeError, ValueError):
        return None
    if not 16 <= age <= 80:
        return None
    for m in re.finditer(rf"(?<!\d){age}\s*ans\b(?!\s*(d['’]|de\s|en\s))", texte, re.IGNORECASE):
        return age
    return None


def _texte(valeur) -> str | None:
    t = str(valeur).strip() if valeur is not None else ""
    return t or None


def _nom_propre(valeur) -> str | None:
    """
    Un nom ou des prénoms écrits tout en majuscules sont remis en forme, une majuscule au début de chaque mot :
    « AKPA » → « Akpa », « ANGE URIEL » → « Ange Uriel », « N'GUESSAN KONÉ » → « N'Guessan Koné ».
    Écrits autrement, ils sont gardés tels quels.
    """
    texte = _texte(valeur)
    return texte.title() if texte and texte.isupper() else texte


MOIS = ["janv.", "fév.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]


def _dates_lisibles(texte: str) -> str:
    """« 2025-02 » → « fév. 2025 » (une date au format technique n'est pas affichée telle quelle)."""
    return re.sub(r"\b(\d{4})-(0[1-9]|1[0-2])\b", lambda m: f"{MOIS[int(m.group(2)) - 1]} {m.group(1)}", texte)


def _periode(valeur, texte: str) -> str | None:
    """La période telle qu'écrite dans le CV ; retirée si elle n'y est pas (l'IA l'aurait inventée)."""
    periode = _texte(valeur)
    return periode if periode and _normaliser_espaces(periode) in _normaliser_espaces(texte) else None


def _normaliser_espaces(t: str) -> str:
    return re.sub(r"\s+", " ", (t or "").lower()).replace("–", "-").replace("—", "-")


MOTS_VIDES = {"de", "du", "des", "la", "le", "les", "et", "en", "au", "aux", "un", "une", "pour", "par", "sur", "avec", "dans", "of", "the", "and", "in"}


def _simplifier(t: str) -> str:
    """Minuscules, sans accents ni ponctuation : « Développement Web » et « developpement-web » se comparent."""
    t = unicodedata.normalize("NFD", str(t or "").lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9+#]+", " ", t)).strip()


def ecrit_dans_le_cv(valeur, texte_simplifie: str, part_min: float = 0.6) -> bool:
    """
    Vrai si l'élément est écrit dans le CV (l'IA ne l'a pas inventé) :
    tel quel, ou au moins part_min des mots importants présents (l'IA a pu remettre les mots dans un autre ordre).
    """
    v = _simplifier(valeur)
    if not v:
        return False
    if re.search(rf"(?<![a-z0-9]){re.escape(v)}(?![a-z0-9])", texte_simplifie):
        return True
    mots = [m for m in v.split() if m not in MOTS_VIDES and len(m) > 1]
    if not mots:
        return False
    trouves = sum(1 for m in mots if re.search(rf"(?<![a-z0-9]){re.escape(m)}(?![a-z0-9])", texte_simplifie))
    return trouves / len(mots) >= part_min


def _liste_textes(valeurs) -> list:
    return [t for t in (_texte(v) for v in (valeurs or []) if not isinstance(v, (dict, list))) if t]


def _sans_doublons(elements: list, cle) -> list:
    vus, garde = set(), []
    for e in elements:
        k = _simplifier(cle(e))
        if k and k not in vus:
            vus.add(k); garde.append(e)
    return garde


def controler_parties(brute: dict, texte: str) -> dict:
    """
    Compétences, formations, certifications, projets et langues : chaque élément doit être écrit dans le CV,
    sinon Python le retire. Les périodes sont gardées seulement si elles sont écrites telles quelles.
    """
    ts = _simplifier(texte)
    competences = _sans_doublons([c for c in _liste_textes(brute.get("competences")) if ecrit_dans_le_cv(c, ts, 1.0)], lambda c: c)
    def objets(cle):
        return [o for o in (brute.get(cle) or []) if isinstance(o, dict)]
    formations = _sans_doublons([
        {"intitule": _texte(f.get("intitule")), "etablissement": _texte(f.get("etablissement")) if ecrit_dans_le_cv(f.get("etablissement"), ts) else None,
         "periode": _periode(f.get("periode"), texte) or ("en cours" if str(f.get("periode") or "").strip().lower() == "en cours" else None)}
        for f in objets("formations") if ecrit_dans_le_cv(f.get("intitule"), ts)], lambda f: f["intitule"])
    certifications = _sans_doublons([
        {"intitule": _texte(c.get("intitule")), "organisme": _texte(c.get("organisme")) if ecrit_dans_le_cv(c.get("organisme"), ts) else None,
         "periode": _periode(c.get("periode"), texte)}
        for c in objets("certifications") if ecrit_dans_le_cv(c.get("intitule"), ts)], lambda c: c["intitule"])
    projets = _sans_doublons([
        {"titre": _texte(p.get("titre")), "description": _texte(p.get("description")),
         "outils": [o for o in _liste_textes(p.get("outils")) if ecrit_dans_le_cv(o, ts, 1.0)]}
        for p in objets("projets") if ecrit_dans_le_cv(p.get("titre"), ts)], lambda p: p["titre"])
    langues = _sans_doublons([
        {"langue": _texte(l.get("langue")), "niveau": _texte(l.get("niveau")) if ecrit_dans_le_cv(l.get("niveau"), ts) else None}
        for l in objets("langues") if ecrit_dans_le_cv(l.get("langue"), ts, 1.0)], lambda l: l["langue"])
    # Le surplus : rangé tel quel par rubrique (il sert surtout à la recherche, qui relit aussi le texte complet)
    autres = []
    for r in brute.get("autres_informations") or brute.get("rubriques") or []:
        if isinstance(r, dict) and _texte(r.get("titre")) and _texte(r.get("contenu")):
            contenu = re.sub(r"\.\s*,", ",", _dates_lisibles(_texte(r.get("contenu")))).rstrip(". ")   # « Athée., Musulman. » → « Athée, Musulman »
            autres.append({"titre": _texte(r.get("titre")), "contenu": contenu})
    return {"competences": competences, "formations": formations, "certifications": certifications,
            "projets": projets, "langues": langues, "autres_informations": autres}


def controler_fiche(brute: dict, texte: str) -> dict:
    """Remet la fiche de l'IA en forme et vérifie ce qui doit être exact."""
    aujourd_hui = date.today()
    ts_cv = _simplifier(texte)
    experiences = []
    for e in brute.get("experiences") or []:
        if not isinstance(e, dict) or not _texte(e.get("poste")):
            continue
        exp = {"poste": _texte(e.get("poste")), "entreprise": _texte(e.get("entreprise")),
               "debut": _texte(e.get("debut")), "fin": _texte(e.get("fin")), "periode": _periode(e.get("periode"), texte),
               # les missions écrites sous ce poste : chacune doit être écrite dans le CV (sinon Python la retire)
               "missions": _sans_doublons([m for m in _liste_textes(e.get("missions")) if ecrit_dans_le_cv(m, ts_cv)], lambda m: m)}
        exp["duree"] = annees_experience([exp], texte, aujourd_hui)   # la durée de ce poste, calculée par Python
        experiences.append(exp)
    date_naissance = date_naissance_du_cv(brute.get("date_naissance"), texte)
    return {
        "nom": _nom_propre(brute.get("nom")),
        "prenom": _nom_propre(brute.get("prenom")),
        "date_naissance": date_naissance,
        # l'âge écrit n'est gardé que s'il n'y a pas de date de naissance (sinon l'âge est calculé à partir d'elle)
        "age": None if date_naissance else age_du_cv(brute.get("age"), texte),
        "email": email_du_cv(_texte(brute.get("email")), texte),
        "telephone": telephone_du_cv(_texte(brute.get("telephone")), texte),
        "localisation": _texte(brute.get("localisation")),
        "titre": domaine_du_cv(brute.get("titre")),   # le domaine, sans « apprenant », « étudiant »…
        "experiences": experiences,
        "annees_experience": annees_experience(experiences, texte, aujourd_hui),
        "liens": liens_du_cv(texte),
        **controler_parties(brute, texte),
        # Le résumé en phrases montré au candidat (écrit par l'IA au dépôt, dans le même appel) ;
        # le candidat peut le corriger ou le compléter : resume_modifie le dit (la recherche lit alors ses phrases)
        "resume": (_texte(brute.get("resume")) or "")[:2000] or None,
        "resume_modifie": bool(brute.get("resume_modifie")),
    }


# ─── Les passages et leurs embeddings ─────────────────────────────────────────

def decouper_en_passages(texte: str) -> list:
    """
    Découpe le texte du CV en passages d'environ TAILLE_PASSAGE caractères, sans couper une ligne.
    Les passages gardent les mots exacts du CV : ils serviront de preuves dans la recherche.
    """
    lignes = [l.strip() for l in texte.splitlines() if l.strip()]
    passages, courant = [], []
    for ligne in lignes:
        if courant and sum(len(l) + 1 for l in courant) + len(ligne) > TAILLE_PASSAGE:
            passages.append("\n".join(courant))
            courant = []
        courant.append(ligne)
    if courant:
        passages.append("\n".join(courant))
    return passages


def calculer_embeddings(textes: list) -> list:
    """Le « sens » de chaque texte : une liste de 384 nombres (le modèle est chargé une seule fois)."""
    global _modele_embeddings
    if _modele_embeddings is None:
        _modele_embeddings = TextEmbedding(NOM_MODELE_EMBEDDINGS)
    return [[round(float(x), 6) for x in vecteur] for vecteur in _modele_embeddings.embed(textes)]


# ─── 1. Préparer : la fiche, sans rien enregistrer ────────────────────────────

def preparer_fiche(texte: str, demander_ia) -> dict:
    """Le texte d'un CV → la fiche vérifiée, rendue au site. N'écrit rien en base."""
    texte = texte.strip()
    if len(texte) < LONGUEUR_MIN_TEXTE:
        raise ValueError("Le texte du CV est vide ou presque : c'est peut-être un PDF scanné (une image).")
    consigne = PROMPT_FICHE + f"\n\nNous sommes le {date.today().strftime('%d/%m/%Y')}."   # pour savoir ce qui est passé ou en cours
    for _ in range(2):
        brute = demander_ia([
            {"role": "system", "content": consigne},
            {"role": "user", "content": texte[:LONGUEUR_MAX_TEXTE]},
        ], max_tokens=8000, modele=MODELE_ANALYSE)
        fiche = controler_fiche(brute, texte)
        # une fiche sans compétences, sans formation et sans rien d'autre est incomplète : on redemande une fois
        if fiche["competences"] or fiche["formations"] or fiche["autres_informations"]:
            return fiche
    return fiche


# ─── 2. Publier : l'enregistrement, quand le candidat a validé ────────────────



def supprimer_anciens_cv(candidat_id: str, cv_garde: int, supabase) -> int:
    """Supprime tous les autres CV du candidat : les fichiers du stockage, puis les lignes (fiches et passages suivent)."""
    anciens = supabase.table("cvs").select("id, chemin_stockage").eq("candidat_id", candidat_id) \
        .neq("id", cv_garde).execute().data or []
    if anciens:
        supabase.storage.from_("cvs").remove([a["chemin_stockage"] for a in anciens])
        supabase.table("cvs").delete().in_("id", [a["id"] for a in anciens]).execute()
    return len(anciens)


def publier_cv(cv_id: int, candidat_id: str, fiche_relue: dict, supabase) -> dict:
    """
    Enregistre le CV n° cv_id avec la fiche que le candidat a lue et acceptée, et supprime son ancien CV.
    La fiche repasse par tous les contrôles Python, à partir du texte du CV.
    """
    cv = supabase.table("cvs").select("texte_complet, chemin_stockage, actif").eq("id", cv_id).single().execute().data
    texte = cv.get("texte_complet") or ""
    fiche = controler_fiche(fiche_relue, texte)
    try:
        supabase.table("fiches_cv").upsert(
            {"cv_id": cv_id, **fiche, "valide_par_candidat": True, "analyse_le": datetime.now(timezone.utc).isoformat()},
            on_conflict="cv_id",
        ).execute()
        # Les passages ne sont calculés qu'une fois par CV
        deja = supabase.table("cv_morceaux").select("id", count="exact").eq("cv_id", cv_id).limit(1).execute()
        if not deja.count:
            passages = decouper_en_passages(texte)
            supabase.table("cv_morceaux").insert(
                [{"cv_id": cv_id, "contenu": c, "embedding": v} for c, v in zip(passages, calculer_embeddings(passages))]
            ).execute()
        # Tout est prêt : l'ancien CV est supprimé, puis le nouveau devient actif (visible des recruteurs)
        nb_supprimes = supprimer_anciens_cv(candidat_id, cv_id, supabase)
        supabase.table("cvs").update({"statut": "analyse", "erreur": None, "actif": True}).eq("id", cv_id).execute()
        print(f"[PUBLIER] ✓ CV {cv_id} publié ({nb_supprimes} ancien(s) CV supprimé(s))")
        return {**fiche, "cv_id": cv_id, "valide_par_candidat": True}
    except Exception as erreur:
        # Rien ne doit rester à moitié : un nouveau CV qui n'a pas pu être publié est retiré
        if not cv.get("actif"):
            supabase.storage.from_("cvs").remove([cv["chemin_stockage"]])
            supabase.table("cvs").delete().eq("id", cv_id).execute()
        print(f"[PUBLIER] ✗ CV {cv_id} : {erreur}")
        raise
