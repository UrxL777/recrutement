"""
Comptes de test : efface tout ce que creer.py a mis en base, à la fin des tests.
Démarche :
  1. retrouver les comptes dont l'adresse finit par @test.ci (et seulement ceux-là)
  2. effacer leurs fichiers dans le stockage (dossier « cvs », sous-dossier = identifiant du compte)
  3. supprimer le compte : la base efface en cascade le profil, les CV, les fiches, les passages,
     les offres reçues et les messages
Les vrais comptes (autre adresse) ne sont jamais touchés. Une question est posée avant d'effacer.

Lancement (dans le dossier ia) :
    python comptes_test/supprimer.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import main  # noqa: E402

DOMAINE = "@test.ci"
supabase = main.supabase


def comptes_de_test() -> list:
    trouves, page = [], 1
    while True:
        utilisateurs = supabase.auth.admin.list_users(page=page, per_page=200)
        trouves += [u for u in utilisateurs if (u.email or "").lower().endswith(DOMAINE)]
        if len(utilisateurs) < 200:
            return trouves
        page += 1


def lancer():
    comptes = comptes_de_test()
    if not comptes:
        print(f"Aucun compte en {DOMAINE} : rien à effacer.")
        return
    for u in comptes:
        print(" ", u.email)
    if input(f"\nEffacer ces {len(comptes)} comptes, leurs CV et leurs messages ? (oui/non) ").strip().lower() != "oui":
        print("Rien n'a été effacé.")
        return
    for u in comptes:
        fichiers = supabase.storage.from_("cvs").list(u.id)
        if fichiers:
            supabase.storage.from_("cvs").remove([f"{u.id}/{f['name']}" for f in fichiers])
        supabase.auth.admin.delete_user(u.id)
        print(f"  effacé : {u.email} ({len(fichiers)} fichier(s))")
    print("Terminé.")


if __name__ == "__main__":
    lancer()
