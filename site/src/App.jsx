// Le plan du site : la connexion, l'espace candidat et l'espace recruteur.
// Démarche : 1. qui est connecté ? (Supabase Auth)  2. son profil (rôle)  3. la bonne page
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { supabase } from './supabase'
import Connexion from './pages/Connexion'
import NouveauMotDePasse from './pages/NouveauMotDePasse'
import Logo from './composants/Logo'
import BandeauInstallation, { ouvrirInstallation } from './composants/BandeauInstallation'
import { IconeTelecharger } from './composants/Icones'
import EspaceCandidat from './pages/EspaceCandidat'
import EspaceRecruteur from './pages/EspaceRecruteur'

function Chargement({ texte = 'Chargement…' }) {
  return <p className="py-24 text-center text-slate-500">{texte}</p>
}

// Le profil n'a pas pu être lu : on dit pourquoi, et on permet de réessayer ou de se déconnecter
function ErreurProfil({ texte, onReessayer }) {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <p className="text-slate-700">{texte}</p>
      <div className="mt-6 flex justify-center gap-3">
        <button onClick={onReessayer} className="rounded-lg bg-principal px-4 py-2 text-white">Réessayer</button>
        <button onClick={() => supabase.auth.signOut()} className="rounded-lg border border-slate-300 px-4 py-2">Se déconnecter</button>
      </div>
    </div>
  )
}

function Entete({ profil }) {
  return (
    <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <span className="hidden sm:inline-flex"><Logo slogan /></span>
        <span className="sm:hidden"><Logo /></span>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden leading-tight text-slate-700 sm:block">
            {profil.prenom} {profil.nom}
            <span className="block text-xs text-slate-500">{profil.role === 'recruteur' ? `Recruteur${profil.entreprise ? ' · ' + profil.entreprise : ''}` : 'Candidat'}</span>
          </span>
          <button onClick={ouvrirInstallation} title="Installer l'application" aria-label="Installer l'application"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 text-principal hover:bg-ciel-pale">
            <IconeTelecharger /><span className="hidden md:inline">Installer l'application</span>
          </button>
          <button onClick={() => supabase.auth.signOut()} className="rounded-xl border border-slate-200 px-3 py-1.5 hover:bg-ciel-pale">
            Déconnexion
          </button>
        </div>
      </div>
    </header>
  )
}

function Pages() {
  const [session, setSession] = useState(undefined)   // undefined = on ne sait pas encore
  const [profil, setProfil] = useState(null)
  const [erreurProfil, setErreurProfil] = useState('')
  const [essai, setEssai] = useState(0)
  // Mot de passe oublié : arrivé par le lien de l'e-mail, ou après avoir tapé le code → choisir un nouveau mot de passe
  const [recuperation, setRecuperation] = useState(() => { try { return sessionStorage.getItem('recuperation_mdp') === 'oui' } catch { return false } })

  // 1. Qui est connecté ? (et être prévenu à chaque connexion ou déconnexion)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((evenement, nouvelle) => {
      setSession(nouvelle)
      // Arrivé par le lien « mot de passe oublié » : il choisit d'abord un nouveau mot de passe
      if (evenement === 'PASSWORD_RECOVERY') setRecuperation(true)
    })
    const parCode = () => setRecuperation(true)
    window.addEventListener('recuperation-mot-de-passe', parCode)
    return () => { data.subscription.unsubscribe(); window.removeEventListener('recuperation-mot-de-passe', parCode) }
  }, [])

  // 2. Son profil : le rôle décide de la page affichée.
  // On ne le relit que si la PERSONNE change (connexion, déconnexion, autre compte) : quand on revient sur l'onglet,
  // Supabase renouvelle la session (nouvel objet, même personne) ; sans cette précaution, l'espace était rechargé
  // et le travail en cours (CV déposé, fiche pas encore publiée, message tapé…) était perdu.
  const idUtilisateur = session?.user?.id
  useEffect(() => {
    setProfil(null)
    setErreurProfil('')
    if (!idUtilisateur) return
    supabase.from('profils').select('*').eq('id', idUtilisateur).maybeSingle()
      .then(({ data, error }) => {
        if (error) setErreurProfil(`Votre profil n'a pas pu être lu : ${error.message}`)
        else if (!data) setErreurProfil('Profil introuvable pour ce compte. Déconnectez-vous, puis reconnectez-vous.')
        else setProfil(data)
      })
  }, [idUtilisateur, essai])

  if (session === undefined) return <Chargement />
  if (!session) {
    return (
      <Routes>
        <Route path="/" element={<Connexion />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    )
  }
  if (recuperation) return <NouveauMotDePasse onTermine={() => { try { sessionStorage.removeItem('recuperation_mdp') } catch { /* rien */ } setRecuperation(false) }} />
  if (erreurProfil) return <ErreurProfil texte={erreurProfil} onReessayer={() => setEssai(essai + 1)} />
  if (!profil) return <Chargement />

  // 3. La bonne page selon le rôle
  const accueil = profil.role === 'recruteur' ? '/recruteur' : '/candidat'
  return (
    <>
      <Entete profil={profil} />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Routes>
          {profil.role === 'candidat' && <Route path="/candidat" element={<EspaceCandidat profil={profil} />} />}
          {profil.role === 'recruteur' && <Route path="/recruteur" element={<EspaceRecruteur profil={profil} />} />}
          <Route path="*" element={<Navigate to={accueil} replace />} />
        </Routes>
      </main>
    </>
  )
}

// L'application : les pages, et le message d'installation par-dessus (sur toutes les pages)
export default function App() {
  return (
    <>
      <Pages />
      <BandeauInstallation />
    </>
  )
}
