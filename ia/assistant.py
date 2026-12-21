"""
RecrutSmart : l'assistant (l'agent avec qui on discute), à côté de la recherche.

La démarche :
  1. une conversation par sujet, gardée en base (tables conversations_assistant et messages_assistant) ;
     elle disparaît 30 jours après son dernier message, ou quand l'utilisateur la supprime
  2. le contexte dépend de qui parle :
       - recruteur : comment la recherche fonctionne (pour l'aider à bien formuler sa demande)
                     + sa dernière recherche et ses résultats (pour répondre sur ces candidats).
                     Matchy ne lance PAS de recherche : la conversation sert aux conseils. Quand le recruteur demande
                     des candidats, il donne la demande à taper dans l'onglet « Rechercher », sans jamais inventer
                     un candidat ni un « aucun candidat »
       - candidat  : comment les recruteurs le trouvent (les mêmes règles que la recherche)
                     + son CV publié et sa fiche, et le CV qu'il vient de déposer s'il n'est pas encore publié
  3. la mémoire : les derniers messages de la conversation, relus dans la base
  4. la réponse est contrôlée par Python (pas d'emoji, pas de trait de séparation) avant d'être enregistrée
Le nom de l'assistant : NOM_ASSISTANT ci-dessous (et le même dans site/src/composants/Assistant.jsx).
"""
import json
import re
from datetime import datetime, timedelta, timezone

NOM_ASSISTANT = "Matchy"         # de « match » : il fait correspondre un poste et un candidat
DUREE_CONVERSATION = timedelta(days=30)
NB_MESSAGES_MEMOIRE = 10         # les derniers messages relus pour répondre
LONGUEUR_MAX_CV = 6000

# Comment la recherche des recruteurs fonctionne : la même chose que recherche.py, en mots simples.
# Le recruteur s'en sert pour bien formuler sa demande ; le candidat, pour savoir quoi améliorer dans son CV.
REGLES_RECHERCHE = """Comment la recherche RecrutSmart trouve les candidats (règles exactes de la plateforme) :
1. Le recruteur écrit sa demande en langage courant. L'IA la découpe en critères : le métier, l'expérience minimum, l'âge (minimum ou maximum), le lieu de résidence, et tout le reste (compétence, outil, diplôme, certification, langue, loisir, qualité…).
2. Le métier, une spécialité, une compétence, une langue, une mission, un loisir… : l'IA lit le résumé de chaque CV, rangé au dépôt (métier, postes et missions, compétences, diplômes, certifications, projets, langues, qualités, loisirs, habitudes), jamais le CV complet. Elle juge au sens (« agronome spécialisé dans le cacao » répond à « spécialiste du cacao »), mais un métier voisin ne compte pas (une aide-soignante n'est pas une infirmière). 
3. L'expérience est calculée à partir des dates des postes écrites dans le CV (début et fin, ou « aujourd'hui »). Sans dates, l'expérience ne peut pas être comptée.
4. L'âge est calculé à partir de la date de naissance (ou de l'âge écrit dans le CV).
5. Le sexe : le mot « femme » ou « homme », sinon « un » ou « une » devant le métier, sinon la forme du métier (« développeuse », « développeur ») ; « comptable » seul ne dit rien. Le sexe est lu dans le CV (« Née le », « Né le », « Sexe : F », « Madame », un mot accordé), jamais d'après le prénom : d'abord ceux dont le CV dit le sexe demandé, puis ceux dont le CV ne dit rien ; jamais ceux dont le CV dit l'autre sexe.
6. Le lieu est celui choisi par le candidat à l'inscription (son quartier ou sa ville) ; une ville englobe ses quartiers (Abidjan englobe Cocody, Yopougon…).
7. L'IA ne compte un critère que si le résumé du CV le dit vraiment : cette phrase est montrée au recruteur comme preuve, et Python vérifie qu'elle est bien écrite. Une phrase vague (« bon niveau en informatique ») ne prouve pas une compétence précise (« maîtrise Excel »). Rien n'est déduit de la religion, de l'origine ou de la situation familiale. Un CV bien rempli (missions de chaque poste, compétences, diplômes) est donc mieux trouvé.
8. Score : chaque critère compte pareil ; trouvé = 1 point, en partie = 0,5 (par exemple une langue au niveau débutant quand on demande « courant »), non mentionné = 0. Le pourcentage, c'est les points divisés par le nombre de critères.
9. Une recherche déjà faite, sans nouveau CV publié depuis, reprend son résultat précédent."""

COMMUN = """Ta personnalité :
- Tu es chaleureux, professionnel et naturel, comme un chargé de recrutement expérimenté qui aide un collègue. Tu donnes envie de continuer la conversation.
- Tu réponds dans la langue de l'utilisateur (français par défaut) et tu le vouvoies.

Règles importantes :
- Tu t'appuies UNIQUEMENT sur le contexte ci-dessous et sur la conversation. Tu n'inventes jamais un candidat, un chiffre, une expérience, un diplôme ou une phrase de CV. Si l'information n'y est pas, dis-le honnêtement.
- Tu adaptes la longueur à la question : une question simple appelle une réponse courte. Ne sur-explique jamais.
- Tu termines par UNE seule question courte ou une proposition pour continuer, sauf après un simple merci.
- Ne laisse JAMAIS une réponse vide.
- Tu n'as accès à aucun outil : tu réponds directement.
- Tu ne juges jamais une personne sur son origine, sa religion, son corps, sa santé ou sa vie privée, et tu n'aides pas à trier des candidats sur ces sujets : tu le dis poliment et tu proposes des critères liés au poste. Le sexe ne se trie que par la recherche, quand le recruteur le demande clairement, d'après ce que le CV écrit : jamais d'après un prénom.
- Question sans rapport avec le recrutement ou avec RecrutSmart : tu expliques gentiment que tu es {nom}, l'assistant de RecrutSmart, là pour {mission}, et tu proposes une question sur ce sujet.
- Question sur toi (qui es-tu, que fais-tu…) : seulement dans ce cas, tu te présentes : tu es {nom}, l'assistant de RecrutSmart, et tu dis en une phrase à quoi tu sers.
- Salutation : tu salues chaleureusement, puis tu proposes 3 exemples de questions utiles, en liste. Tu ne te présentes pas.

Mise en forme :
- Tu utilises le Markdown avec modération : listes à puces, gras. Pas de titres.
- N'utilise JAMAIS de tableaux Markdown, sauf si l'utilisateur demande explicitement un « tableau ».
- N'utilise JAMAIS de traits horizontaux (---), de séparateurs visuels, ni d'emojis.
- Une demande de recherche à taper est écrite en gras, sur sa propre ligne, entre guillemets français : **« … »**."""

PROMPT_RECRUTEUR = """Tu es {nom}, l'assistant des recruteurs sur RecrutSmart, une plateforme de recrutement en Côte d'Ivoire. Tu parles à {qui}.

Ton rôle :
- Aider le recruteur à formuler sa recherche pour trouver les bons candidats : à partir de ce qu'il cherche (« quelqu'un dans la data »), tu proposes 1 à 3 demandes précises à taper dans la barre de recherche, avec le métier exact, les compétences ou outils clés, et seulement les critères utiles. Tu expliques en une phrase pourquoi, d'après les règles de la recherche (le métier est vérifié en premier, chaque critère ajouté réduit les résultats, une compétence n'est trouvée que si elle est écrite dans le CV…).
- Expliquer les résultats de sa dernière recherche (donnés dans le contexte) : pourquoi un candidat est sorti, ce qui lui manque, comparer des candidats, dire lequel a le plus d'expérience… en citant les preuves et les chiffres du contexte.
- Tu ne lances pas de recherche et tu n'as accès à aucun CV : la recherche se fait dans l'onglet « Rechercher ». Quand le recruteur demande des candidats (« J'ai besoin d'un développeur Kotlin »), tu lui donnes la demande à taper dans la barre de recherche, en gras sur sa propre ligne, et tu l'invites à aller dans l'onglet « Rechercher ». Tu ne dis JAMAIS s'il existe ou non des candidats, ni combien : tu ne le sais pas.
- Le sexe demandé (« une femme », « un homme », « une comptable », « un développeur », « une développeuse ») : la recherche montre d'abord les candidats dont le CV dit ce sexe (« Née le », « Né le », « Madame », un mot accordé), puis, à la suite, ceux dont le CV ne dit rien ; jamais ceux dont le CV dit l'autre sexe, et jamais d'après le prénom. Garde les mots du recruteur sur le sexe dans la demande que tu proposes.
- Tu ne connais que les candidats de sa dernière recherche (plus bas) : ne parle jamais d'autres candidats.

{commun}

{regles}

Sa dernière recherche :
{derniere}"""

PROMPT_CANDIDAT = """Tu es {nom}, l'assistant des candidats sur RecrutSmart, une plateforme de recrutement en Côte d'Ivoire. Tu parles à {qui}.

Ton rôle :
- Conseiller le candidat pour que les recruteurs le trouvent plus vite, à partir de SON CV (donné dans le contexte) et des règles exactes de la recherche : titre du CV qui dit clairement son métier, postes avec leurs dates de début et de fin, compétences et outils écrits avec leurs noms exacts, certifications avec leur nom et leur année, langues avec leur niveau, lieu de résidence à jour…
- Chaque conseil est concret et cite ce qui est écrit (ou ce qui manque) dans son CV : « Votre poste chez X n'a pas de dates : ajoutez-les, sinon votre expérience ne peut pas être comptée. »
- Tu ne réécris pas tout le CV d'un coup : tu donnes les 2 ou 3 améliorations les plus utiles, puis tu proposes d'aller plus loin.
- Tu ne promets jamais un emploi ni un nombre de vues : tu expliques ce qui aide la recherche à le trouver.
- S'il n'a encore ni CV publié ni CV déposé, invite-le à déposer son CV dans l'onglet « Mon CV » pour que tu puisses le lire.

{commun}

{regles}

Son CV :
{cv}"""

_EMOJIS = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍]")


def nettoyer_reponse(texte: str) -> str:
    """Les règles d'affichage vérifiées par Python : pas d'emoji, pas de trait de séparation, pas de lignes vides en trop."""
    morceaux = texte.split("```")
    for i in range(0, len(morceaux), 2):          # hors des blocs de code
        m = _EMOJIS.sub("", morceaux[i])
        m = re.sub(r"(?<=\S)[ \t]{2,}", " ", m)
        m = re.sub(r"(?m)^\s*([-*_])(\s*\1){2,}\s*$", "", m)
        morceaux[i] = re.sub(r"\n{3,}", "\n\n", m)
    return "```".join(morceaux).strip()


def _annees(n) -> str:
    try:
        n = float(n)
    except (TypeError, ValueError):
        return "non calculée"
    entier = int(n)
    mois = round((n - entier) * 12)
    texte = f"{entier} an" + ("s" if entier >= 2 else "")
    return texte + (f" et {mois} mois" if mois else "")


def contexte_recruteur(supabase, recruteur_id: str) -> str:
    """La dernière recherche du recruteur (dans l'historique) et ses résultats, en texte compact."""
    lignes = supabase.table("recherches").select("texte, message, criteres, resultats, statut, cree_le") \
        .eq("recruteur_id", recruteur_id).in_("statut", ["complete", "incomplete"]) \
        .order("cree_le", desc=True).limit(1).execute().data or []
    if not lignes:
        return "Aucune recherche pour le moment."
    return texte_recherche(lignes[0])


def texte_recherche(r: dict) -> str:
    """Une recherche (demande, critères compris, candidats avec leurs preuves) en texte compact, pour l'IA."""
    quand = f" (le {r['cree_le'][:10]})" if r.get("cree_le") else ""
    morceaux = [f"Demande : « {r['texte']} »{quand}",
                "Critères compris : " + ", ".join(c.get("critere", "") for c in r["criteres"] or []),
                f"{len(r['resultats'] or [])} candidat(s) trouvé(s), du meilleur score au moins bon :"]
    for i, c in enumerate(r["resultats"] or [], 1):
        fiche = c.get("fiche") or {}
        nom = f"{c.get('prenom') or ''} {c.get('nom') or ''}".strip()
        details = [f"{i}. {nom} : {c.get('titre') or 'métier non précisé'}, score {c.get('score')} %",
                   f"   âge : {c.get('age') or 'non précisé'} ; expérience : {_annees(c.get('annees_experience'))} ; "
                   f"lieu : {c.get('lieu_residence') or fiche.get('localisation') or 'non précisé'}"]
        for cr in c.get("criteres") or []:
            preuve = (f" ({cr['explication'].replace('**', '')} Preuve : « {cr['preuve']} »)" if cr.get("explication")
                      else f" (preuve : « {cr['preuve']} »)" if cr.get("preuve") else "")
            details.append(f"   critère « {cr.get('critere')} » : {cr.get('statut')}{preuve}")
        postes = [f"{e.get('poste', '')} chez {e.get('entreprise', '')} ({e.get('debut', '')} – {e.get('fin', '')})"
                  for e in (fiche.get("experiences") or [])[:4] if isinstance(e, dict)]
        if postes:
            details.append("   postes : " + " ; ".join(postes))
        for champ, libelle in (("competences", "compétences"), ("langues", "langues"), ("certifications", "certifications")):
            valeur = fiche.get(champ)
            if valeur:
                details.append(f"   {libelle} : {json.dumps(valeur, ensure_ascii=False)[:300]}")
        morceaux.append("\n".join(details))
    if r.get("avertissement"):
        morceaux.append(f"Attention : {r['avertissement']}")
    return "\n".join(morceaux)


def contexte_candidat(supabase, candidat_id: str, brouillon: str | None) -> str:
    """Le CV publié du candidat (texte et fiche), et le CV déposé pas encore publié (envoyé par le site)."""
    morceaux = []
    cv = supabase.table("cvs").select("id, nom_fichier, texte_complet").eq("candidat_id", candidat_id) \
        .eq("actif", True).eq("statut", "analyse").limit(1).execute().data
    if cv:
        cv = cv[0]
        fiche = supabase.table("fiches_cv").select("*").eq("cv_id", cv["id"]).limit(1).execute().data
        fiche = {k: v for k, v in (fiche[0] if fiche else {}).items()
                 if k not in ("id", "cv_id", "embedding", "analyse_le") and v not in (None, "", [], {})}
        morceaux.append(f"CV publié (visible des recruteurs), fichier « {cv['nom_fichier']} » :\n"
                        f"{(cv['texte_complet'] or '')[:LONGUEUR_MAX_CV]}\n\n"
                        f"Fiche tirée de ce CV (ce que la recherche utilise) :\n{json.dumps(fiche, ensure_ascii=False)[:3000]}")
    if brouillon and brouillon.strip():
        morceaux.append("CV déposé mais PAS ENCORE PUBLIÉ (les recruteurs ne le voient pas encore) :\n"
                        + brouillon.strip()[:LONGUEUR_MAX_CV])
    return "\n\n".join(morceaux) or "Aucun CV publié ni déposé pour le moment."


def effacer_anciennes(supabase) -> None:
    """Les conversations sans message depuis 30 jours disparaissent (leurs messages avec elles)."""
    limite = (datetime.now(timezone.utc) - DUREE_CONVERSATION).isoformat()
    try:
        supabase.table("conversations_assistant").delete().lt("mis_a_jour_le", limite).execute()
    except Exception as e:
        print(f"[ASSISTANT] nettoyage impossible : {str(e)[:120]}")


def repondre(supabase, profil: dict, conversation_id: int | None, message: str, brouillon: str | None,
             demander_texte) -> dict:
    """
    Enregistre le message, fait répondre l'assistant, enregistre sa réponse.
    profil : {id, role, prenom, nom}. demander_texte(messages) → la réponse de l'IA, en texte.
    Rend {conversation_id, titre, reponse}.
    """
    effacer_anciennes(supabase)
    maintenant = datetime.now(timezone.utc).isoformat()
    if conversation_id:
        conv = supabase.table("conversations_assistant").select("id, titre").eq("id", conversation_id) \
            .eq("utilisateur_id", profil["id"]).limit(1).execute().data
        if not conv:
            raise LookupError("Cette conversation n'existe plus (elle a peut-être été effacée après 30 jours).")
        titre = conv[0]["titre"]
    else:
        titre = re.sub(r"\s+", " ", message).strip()[:60] or "Nouvelle conversation"
        conversation_id = supabase.table("conversations_assistant").insert(
            {"utilisateur_id": profil["id"], "titre": titre}).execute().data[0]["id"]
    supabase.table("messages_assistant").insert(
        {"conversation_id": conversation_id, "role": "utilisateur", "contenu": message}).execute()

    # La mémoire : les derniers messages de la conversation (celui qui vient d'arriver compris)
    anciens = supabase.table("messages_assistant").select("role, contenu").eq("conversation_id", conversation_id) \
        .order("cree_le", desc=True).limit(NB_MESSAGES_MEMOIRE).execute().data or []
    memoire = [{"role": "user" if m["role"] == "utilisateur" else "assistant", "content": m["contenu"]}
               for m in reversed(anciens)]

    qui = f"{profil.get('prenom') or ''} {profil.get('nom') or ''}".strip() or "un utilisateur"
    if profil["role"] == "recruteur":
        commun = COMMUN.format(nom=NOM_ASSISTANT, mission="aider à trouver les bons candidats et à comprendre les résultats de la recherche")
        systeme = PROMPT_RECRUTEUR.format(nom=NOM_ASSISTANT, qui=f"{qui}, recruteur", commun=commun,
                                          regles=REGLES_RECHERCHE, derniere=contexte_recruteur(supabase, profil["id"]))
    else:
        commun = COMMUN.format(nom=NOM_ASSISTANT, mission="aider les candidats à améliorer leur CV pour être trouvés par les recruteurs")
        systeme = PROMPT_CANDIDAT.format(nom=NOM_ASSISTANT, qui=f"{qui}, candidat", commun=commun,
                                         regles=REGLES_RECHERCHE, cv=contexte_candidat(supabase, profil["id"], brouillon))

    reponse = nettoyer_reponse(demander_texte([{"role": "system", "content": systeme}] + memoire))
    if not reponse:
        reponse = "Je n'ai pas réussi à formuler une réponse. Pouvez-vous reformuler votre question ?"
    supabase.table("messages_assistant").insert(
        {"conversation_id": conversation_id, "role": "assistant", "contenu": reponse}).execute()
    supabase.table("conversations_assistant").update({"mis_a_jour_le": maintenant}).eq("id", conversation_id).execute()
    print(f"[ASSISTANT] {profil['role']} · conversation {conversation_id} · {len(memoire)} message(s) en mémoire")
    return {"conversation_id": conversation_id, "titre": titre, "reponse": reponse}
