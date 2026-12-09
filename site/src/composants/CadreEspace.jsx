// Le cadre d'un espace connecté (candidat ou recruteur), comme la maquette validée.
// Démarche :
//   - sur ordinateur : un haut de page bleu marine avec le menu, le titre de l'écran et, à droite, les photos
//     en diaporama, en couleur, fondues dans le bleu (comme l'image Pinterest « Auréa ») ; une vague en bas ;
//     puis le contenu, puis le pied de page (Navigation, Aide, Contact)
//   - sur téléphone : l'application reste directe : une barre blanche en haut, le menu en bas (Onglets), pas de pied de page
//   - l'écran affiché reste dans l'adresse (?onglet=…) : « Retour » du navigateur passe d'un écran à l'autre
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import Logo from './Logo'
import Onglets from './Onglets'
import { ouvrirInstallation } from './BandeauInstallation'
import { IconeTelecharger } from './Icones'
import { NOM_ASSISTANT } from './Assistant'

export const PHOTOS = [
  ['/images/1-poignee-de-main.jpg', 'Une poignée de main au-dessus de CV posés sur un bureau'],
  ['/images/2-entretien.jpg', 'Un recruteur échange avec un candidat pendant un entretien'],
  ['/images/3-bureau.jpg', 'Une équipe au travail dans un bureau lumineux'],
]
const DUREE_PHOTO = 5000   // une nouvelle photo toutes les 5 secondes

// Écran d'ordinateur (640 px et plus) ? L'accueil et le pied de page n'existent que là.
export function useEcranLarge() {
  const requete = '(min-width: 640px)'
  const [large, setLarge] = useState(() => typeof window === 'undefined' || window.matchMedia(requete).matches)
  useEffect(() => {
    const m = window.matchMedia(requete)
    const changer = () => setLarge(m.matches)
    m.addEventListener('change', changer)
    return () => m.removeEventListener('change', changer)
  }, [])
  return large
}

// Ouvre Matchy (le panneau de l'assistant a sa propre adresse : ?assistant=…)
function useOuvrirAssistant() {
  const [, setParametres] = useSearchParams()
  return () => setParametres((avant) => { const suite = new URLSearchParams(avant); suite.set('assistant', 'nouvelle'); return suite })
}

// Le haut de page sur ordinateur
function HautDePage({ profil, menu, actif, onChanger, titre, texte, accueil, bouton, onBouton }) {
  const [photo, setPhoto] = useState(0)
  const ouvrirAssistant = useOuvrirAssistant()
  useEffect(() => {
    const minuteur = setInterval(() => setPhoto((p) => (p + 1) % PHOTOS.length), DUREE_PHOTO)
    return () => clearInterval(minuteur)
  }, [photo])   // un clic sur un point relance le compte à rebours
  const initiales = `${profil.prenom?.[0] ?? ''}${profil.nom?.[0] ?? ''}`.toUpperCase()
  return (
    <header className="relative hidden min-h-[440px] overflow-hidden bg-marine pb-28 text-white sm:block">
      {/* les photos, à droite, en couleur : leur bord gauche se fond dans le bleu */}
      <div className="photo-fondue" aria-hidden="true">
        {PHOTOS.map(([src], i) => (
          <div key={src} className="absolute inset-0 bg-cover bg-[center_15%] transition-opacity duration-[1200ms]"
            style={{ backgroundImage: `url(${src})`, opacity: i === photo ? 1 : 0 }} />
        ))}
      </div>
      <nav aria-label="Menu" className="relative mx-auto flex max-w-6xl flex-wrap items-center gap-x-7 gap-y-3 px-4 py-4">
        <button type="button" onClick={() => onChanger('accueil')}><Logo clair /></button>
        <div className="flex flex-1 flex-wrap gap-x-6 gap-y-1 text-[15px]">
          {menu.map((o) => (
            <button key={o.id} type="button" onClick={() => onChanger(o.id)} aria-current={o.id === actif ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 border-b-2 pb-1 ${o.id === actif ? 'border-or font-semibold text-white' : 'border-transparent text-[#dbe4f7] hover:text-white'}`}>
              {o.texte}
              {o.nb > 0 && <span className="min-w-[18px] rounded-full bg-or px-1.5 text-center text-[11px] leading-[18px] font-bold text-marine">{o.nb}</span>}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-2.5 text-sm text-[#dbe4f7]">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-or font-bold text-marine">{initiales}</span>{profil.prenom}
        </span>
        <button onClick={ouvrirInstallation} title="Installer l'application" aria-label="Installer l'application" className="text-[#c4d2f0] hover:text-white"><IconeTelecharger /></button>
        <button onClick={() => supabase.auth.signOut()} className="text-sm text-[#c4d2f0] hover:text-white">Se déconnecter</button>
      </nav>
      <div className="relative mx-auto max-w-6xl px-4 pt-12">
        <div className="max-w-[520px]">
          <h1 className="text-[38px] leading-tight font-extrabold">{titre}</h1>
          <p className="mt-2.5 text-[17px] leading-relaxed text-[#dbe4f7]">{texte}</p>
          {accueil && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={onBouton} className="h-13 rounded-xl bg-or px-6 font-bold text-marine hover:brightness-105">{bouton}</button>
              <button type="button" onClick={ouvrirAssistant} className="h-13 rounded-xl border border-white/40 px-5 font-semibold hover:bg-white/10">Poser une question à {NOM_ASSISTANT}</button>
            </div>
          )}
        </div>
        <div className="mt-6 flex gap-1.5">
          {PHOTOS.map(([, alt], i) => (
            <button key={alt} type="button" onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1} : ${alt}`}
              className={`h-2 rounded transition-all ${i === photo ? 'w-6 bg-or' : 'w-2 bg-white/45'}`} />
          ))}
        </div>
      </div>
      <svg aria-hidden="true" viewBox="0 0 1440 80" preserveAspectRatio="none" className="absolute -bottom-px left-0 h-[70px] w-full">
        <path d="M0 30 C320 90 760 -10 1100 40 C1260 62 1370 56 1440 46 V80 H0 Z" fill="var(--color-fond)" />
      </svg>
    </header>
  )
}

// La barre du haut sur téléphone (inchangée : l'application reste directe)
function BarreTelephone() {
  return (
    <header className="sticky top-0 z-10 border-b border-slate-200 bg-white sm:hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <Logo />
        <div className="flex items-center gap-2 text-sm">
          <button onClick={ouvrirInstallation} title="Installer l'application" aria-label="Installer l'application"
            className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-principal hover:bg-ciel-pale"><IconeTelecharger /></button>
          <button onClick={() => supabase.auth.signOut()} className="rounded-xl border border-slate-200 px-3 py-1.5 hover:bg-ciel-pale">Déconnexion</button>
        </div>
      </div>
    </header>
  )
}

// Le pied de page (ordinateur seulement)
function PiedDePage({ menu, onChanger }) {
  const ouvrirAssistant = useOuvrirAssistant()
  const lien = 'text-left text-[#c4d2f0] hover:text-or'
  return (
    <footer className="hidden bg-marine text-[#c4d2f0] sm:block">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 pt-13 pb-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid content-start gap-3">
          <Logo clair />
          <p className="text-sm leading-relaxed">La plateforme qui met en relation candidats et recruteurs en Côte d'Ivoire : l'IA lit chaque CV et montre pourquoi un profil correspond.</p>
        </div>
        <div className="grid content-start gap-2.5 text-sm">
          <b className="text-[13px] tracking-[0.1em] text-or">NAVIGATION</b>
          {[{ id: 'accueil', texte: 'Accueil' }, ...menu].map((o) => <button key={o.id} type="button" onClick={() => onChanger(o.id)} className={lien}>{o.texte}</button>)}
        </div>
        <div className="grid content-start gap-2.5 text-sm">
          <b className="text-[13px] tracking-[0.1em] text-or">AIDE</b>
          <button type="button" onClick={ouvrirAssistant} className={lien}>Poser une question à {NOM_ASSISTANT}</button>
          <button type="button" onClick={ouvrirInstallation} className={lien}>Installer l'application</button>
        </div>
        <div className="grid content-start gap-2.5 text-sm">
          <b className="text-[13px] tracking-[0.1em] text-or">CONTACT</b>
          <span>Abidjan, Côte d'Ivoire</span>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-4.5 text-[13px]">
          <span>© {new Date().getFullYear()} RecrutSmart. Tous droits réservés.</span><span>Fait à Abidjan</span>
        </div>
      </div>
    </footer>
  )
}

// menu : les écrans de l'espace [{ id, texte, icone, teinte, nb }] (sans l'accueil) ;
// entetes : { id: [titre, texte] } ; accueil : { bouton, onBouton } pour le bouton doré de l'accueil
export default function CadreEspace({ profil, menu, actif, onChanger, entetes, accueil, children }) {
  const [titre, texte] = entetes[actif] || entetes.accueil
  return (
    <>
      <BarreTelephone />
      <HautDePage profil={profil} menu={[{ id: 'accueil', texte: 'Accueil' }, ...menu]} actif={actif} onChanger={onChanger}
        titre={titre} texte={texte} accueil={actif === 'accueil'} bouton={accueil.bouton} onBouton={accueil.onBouton} />
      <main className={`relative mx-auto max-w-6xl px-4 pt-6 pb-24 sm:pb-16 ${actif === 'accueil' ? 'sm:pt-0' : 'sm:pt-2'}`}>
        {children}
      </main>
      <Onglets actif={actif} onChanger={onChanger} onglets={menu} />
      <PiedDePage menu={menu} onChanger={onChanger} />
    </>
  )
}
