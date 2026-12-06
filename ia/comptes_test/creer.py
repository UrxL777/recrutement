"""
Comptes de test : inscrit les candidats des CV de test et publie leur CV, comme s'ils l'avaient fait sur le site.
Démarche, pour chaque CV (liste dans comptes.json) :
  1. créer le compte (déjà confirmé) avec le prénom, le nom et la commune → le trigger crée le profil
  2. ranger le fichier dans le stockage Supabase (dossier « cvs », sous-dossier = identifiant du candidat)
  3. créer la ligne du CV avec son texte (déjà extrait par le code même du site : dossier textes/)
  4. l'IA prépare la fiche, puis la publie (les mêmes fonctions que /preparer-cv et /publier-cv)
Relançable : un compte déjà créé est repris, un CV déjà publié est sauté.
Tous les comptes ont une adresse en @test.ci : supprimer.py les retrouve et efface tout.

Lancement (dans le dossier ia, le serveur n'a pas besoin de tourner) :
    python comptes_test/creer.py            tous les CV sauf d01 (Aya, déjà inscrite à la main)
    python comptes_test/creer.py d03 d07    seulement ces CV
"""
import json
import sys
import time
from pathlib import Path

DOSSIER = Path(__file__).resolve().parent
sys.path.insert(0, str(DOSSIER.parent))   # pour importer main.py (clés du fichier .env, Supabase, Groq)
import main  # noqa: E402

MOT_DE_PASSE = "Test1234!"
TYPES = {"pdf": "application/pdf", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
supabase = main.supabase


def comptes_existants() -> dict:
    """Les comptes déjà inscrits : adresse e-mail → identifiant."""
    trouves, page = {}, 1
    while True:
        utilisateurs = supabase.auth.admin.list_users(page=page, per_page=200)
        for u in utilisateurs:
            trouves[(u.email or "").lower()] = u.id
        if len(utilisateurs) < 200:
            return trouves
        page += 1


def inscrire(compte: dict, existants: dict) -> str:
    if compte["email"] in existants:
        print("   compte déjà créé")
        return existants[compte["email"]]
    reponse = supabase.auth.admin.create_user({
        "email": compte["email"], "password": MOT_DE_PASSE, "email_confirm": True,
        "user_metadata": {"role": "candidat", "prenom": compte["prenom"], "nom": compte["nom"],
                          "lieu_residence": compte["lieu_residence"], "entreprise": "", "site_web": ""},
    })
    print("   compte créé")
    return reponse.user.id


def publier(compte: dict, candidat_id: str):
    deja = supabase.table("cvs").select("id").eq("candidat_id", candidat_id).eq("actif", True).execute().data
    if deja:
        print("   CV déjà publié")
        return
    fichier = DOSSIER / "cv" / compte["fichier"]
    texte = (DOSSIER / "textes" / (fichier.stem + ".txt")).read_text(encoding="utf-8")
    extension = fichier.suffix[1:].lower()
    nom_propre = f"{compte['cv']}.{extension}"
    chemin = f"{candidat_id}/{int(time.time() * 1000)}_{nom_propre}"

    # 1. la fiche (l'IA), avant d'enregistrer quoi que ce soit : si l'IA échoue, rien ne reste à moitié fait
    fiche = main.analyse.preparer_fiche(texte, main.demander_ia)
    # 2. le fichier et la ligne du CV, puis la publication (fiche contrôlée, passages, CV activé)
    supabase.storage.from_("cvs").upload(chemin, fichier.read_bytes(), {"content-type": TYPES[extension]})
    cv = supabase.table("cvs").insert({
        "candidat_id": candidat_id, "nom_fichier": fichier.name, "type_fichier": extension,
        "taille": fichier.stat().st_size, "chemin_stockage": chemin, "texte_complet": texte, "actif": False,
    }).execute().data[0]
    publiee = main.analyse.publier_cv(cv["id"], candidat_id, fiche, supabase)
    print(f"   CV publié : {publiee.get('titre') or 'domaine non trouvé'}")


def lancer():
    comptes = json.loads((DOSSIER / "comptes.json").read_text(encoding="utf-8"))
    choisis = sys.argv[1:] or [c["cv"] for c in comptes if c["cv"] != "d01"]
    existants = comptes_existants()
    echecs = []
    for compte in comptes:
        if compte["cv"] not in choisis:
            continue
        print(f"{compte['cv']}  {compte['prenom']} {compte['nom']}  <{compte['email']}>")
        try:
            publier(compte, inscrire(compte, existants))
        except Exception as erreur:
            print(f"   ÉCHEC : {erreur}")
            echecs.append(compte["cv"])
    print(f"\nMot de passe de tous les comptes : {MOT_DE_PASSE}")
    if echecs:
        print(f"À relancer plus tard : python comptes_test/creer.py {' '.join(echecs)}")
    else:
        print("Tout est publié.")


if __name__ == "__main__":
    lancer()
