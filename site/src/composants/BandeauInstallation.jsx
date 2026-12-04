// Le message d'installation : RecrutSmart s'installe comme une application, sans passer par un store (PWA)
// Démarche (la même que sur OpenData) :
//   1. à chaque visite, sur ordinateur comme sur téléphone, une fenêtre s'ouvre au milieu de l'écran ;
//      cliquer à côté ne la ferme pas : seul « OK, compris » la ferme (pour cette visite : sessionStorage).
//      Si le visiteur coche « Ne plus afficher ce message », elle ne revient plus dans ce navigateur (localStorage).
//   2. si l'application est déjà installée (ouverte comme une application), rien ne s'affiche
//   3. la marche à suivre dépend de l'appareil :
//        - Android, et ordinateur avec Chrome ou Edge : le bouton « Installer maintenant » lance l'installation
//          (événement beforeinstallprompt du navigateur)
//        - iPhone et iPad : Apple n'autorise pas de bouton ; on montre les 2 gestes dans Safari
//        - ordinateur : l'icône d'installation de la barre d'adresse, ou le menu du navigateur
//   4. le bouton « Installer l'application » (en-tête, page de connexion) rouvre la fenêtre (événement ouvrir-installation)
import { useEffect, useState } from 'react'
import Logo from './Logo'
import { IconeCarrePlus, IconeEcranInstaller, IconePartager, IconeTelecharger } from './Icones'

const CLE_JAMAIS = 'installation_ne_plus_afficher'
const CLE_VISITE = 'installation_vu_cette_visite'

const estInstallee = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
const estApple = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const estTelephone = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || estApple()
const estSafariMac = () => /macintosh/i.test(navigator.userAgent) && /safari/i.test(navigator.userAgent) && !/chrome|edg/i.test(navigator.userAgent)

export function ouvrirInstallation() { window.dispatchEvent(new Event('ouvrir-installation')) }

function Etape({ numero, children }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ciel text-xs font-bold text-principal">{numero}</span>
      {children}
    </li>
  )
}

export default function BandeauInstallation() {
  const [demande, setDemande] = useState(null)   // l'événement d'installation du navigateur, gardé pour le bouton
  const [visible, setVisible] = useState(false)
  const [plusJamais, setPlusJamais] = useState(false)

  useEffect(() => {
    if (estInstallee()) return
    const garder = (e) => { e.preventDefault(); setDemande(e) }
    const installee = () => setVisible(false)
    const ouvrir = () => setVisible(true)
    window.addEventListener('beforeinstallprompt', garder)
    window.addEventListener('appinstalled', installee)
    window.addEventListener('ouvrir-installation', ouvrir)
    let dejaVu = false
    try { dejaVu = localStorage.getItem(CLE_JAMAIS) === 'oui' || sessionStorage.getItem(CLE_VISITE) === 'oui' } catch { /* pas de mémoire : on montre le message */ }
    const minuterie = dejaVu ? null : setTimeout(() => setVisible(true), 1500)
    return () => {
      clearTimeout(minuterie)
      window.removeEventListener('beforeinstallprompt', garder)
      window.removeEventListener('appinstalled', installee)
      window.removeEventListener('ouvrir-installation', ouvrir)
    }
  }, [])

  // Pendant que la fenêtre est ouverte, la page derrière ne défile pas
  useEffect(() => {
    document.body.style.overflow = visible ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [visible])

  function compris() {
    setVisible(false)
    try {
      sessionStorage.setItem(CLE_VISITE, 'oui')
      if (plusJamais) localStorage.setItem(CLE_JAMAIS, 'oui')
    } catch { /* rien à garder */ }
  }
  async function installer() {
    if (!demande) return
    demande.prompt()
    const { outcome } = await demande.userChoice
    setDemande(null)
    if (outcome === 'accepted') compris()
  }

  if (!visible || estInstallee()) return null
  const apple = estApple(), telephone = estTelephone()

  return (
    // Le voile ne ferme PAS la fenêtre : seul « OK, compris » la ferme
    <div className="fixed inset-0 z-[70] grid place-items-center bg-marine/50 p-4" role="dialog" aria-modal="true" aria-labelledby="titre-installation">
      <div className="flex w-full max-w-md flex-col gap-4 overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="h-1.5 bg-gradient-to-r from-principal via-violet-500 to-or" aria-hidden="true" />
        <div className="flex flex-col gap-4 px-6 pb-6">
          <div className="flex items-center gap-3">
            <Logo taille={44} texte={false} />
            <h2 id="titre-installation" className="text-xl leading-tight font-bold">Installez RecrutSmart sur votre {telephone ? 'téléphone' : 'ordinateur'}</h2>
          </div>
          <p className="text-sm text-slate-700">
            RecrutSmart n'est pas encore sur les stores : vous pouvez l'installer <b>directement depuis ce site</b>, sur téléphone comme sur ordinateur.
            Il s'ouvre ensuite comme une application, avec son icône.
          </p>

          {demande && (
            <button type="button" onClick={installer} className="inline-flex items-center justify-center gap-2 rounded-xl bg-principal py-3 font-semibold text-white hover:bg-principal-fonce">
              <IconeTelecharger /> Installer maintenant
            </button>
          )}

          <ol className="flex flex-col gap-2.5 rounded-xl bg-ciel-pale p-4 text-sm text-slate-700">
            {apple ? (
              <>
                <Etape numero="1">Dans Safari, touchez <span className="text-principal"><IconePartager /></span> <b>Partager</b></Etape>
                <Etape numero="2">Choisissez <span className="text-principal"><IconeCarrePlus /></span> <b>Sur l'écran d'accueil</b></Etape>
              </>
            ) : telephone ? (
              <>
                <Etape numero="1">Ouvrez le menu <b>⋮</b> de votre navigateur</Etape>
                <Etape numero="2">Choisissez <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b></Etape>
              </>
            ) : estSafariMac() ? (
              <>
                <Etape numero="1">Dans le menu <b>Fichier</b> de Safari</Etape>
                <Etape numero="2">Choisissez <b>Ajouter au Dock</b></Etape>
              </>
            ) : (
              <>
                <Etape numero="1">Cliquez sur l'icône <span className="text-principal"><IconeEcranInstaller /></span> à droite de la barre d'adresse, ou ouvrez le menu <b>⋮</b></Etape>
                <Etape numero="2">Choisissez <b>Installer RecrutSmart</b></Etape>
              </>
            )}
          </ol>
          <p className="text-xs text-slate-500">Vous retrouverez ces explications à tout moment avec le bouton « Installer l'application ».</p>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 select-none">
              <input type="checkbox" checked={plusJamais} onChange={(e) => setPlusJamais(e.target.checked)} className="h-4 w-4 accent-[#2453d6]" />
              Ne plus afficher ce message
            </label>
            <button type="button" onClick={compris} autoFocus className="rounded-xl border border-slate-200 px-6 py-2.5 text-sm font-semibold hover:border-principal hover:text-principal">
              OK, compris
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
