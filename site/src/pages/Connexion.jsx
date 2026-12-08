// La connexion et l'inscription (Supabase Auth). Le mot de passe n'est jamais géré par notre code.
// Démarche :
//   1. à gauche (en haut sur téléphone), le panneau bleu marine : diaporama de photos, logo, phrase d'accroche
//   2. à droite, trois étapes possibles :
//        connexion → (pas de compte) choix du type de compte (candidat ou recruteur) → informations
//   3. à l'inscription, le rôle, le nom… partent avec le compte : le trigger creer_profil crée le profil
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import Logo from '../composants/Logo'
import { ouvrirInstallation } from '../composants/BandeauInstallation'
import { IconeBouclier, IconeCadeau, IconeCadenas, IconeDocument, IconeEntreprise, IconeFleche, IconeGlobe, IconeLieu, IconeMail, IconePersonne, IconeTelecharger, IconeValider, MainSalut } from '../composants/Icones'
import ChampMotDePasse from '../composants/ChampMotDePasse'

const TRADUCTIONS = [
  [/invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
  [/email not confirmed/i, 'Confirmez votre adresse e-mail (lien reçu par e-mail), puis reconnectez-vous.'],
  [/already registered/i, 'Un compte existe déjà avec cette adresse e-mail.'],
  [/password should be at least/i, 'Le mot de passe doit contenir au moins 6 caractères.'],
  [/database error saving new user/i, 'Inscription refusée : vérifiez les champs obligatoires.'],
  [/rate limit|too many/i, 'Trop de tentatives. Patientez quelques minutes.'],
]
const traduire = (message) => (TRADUCTIONS.find(([motif]) => motif.test(message)) || [null, message])[1]

const PHOTOS = [
  ['/images/1-poignee-de-main.jpg', 'Une poignée de main au-dessus de CV posés sur un bureau'],
  ['/images/2-entretien.jpg', 'Un recruteur échange avec un candidat pendant un entretien'],
  ['/images/3-bureau.jpg', 'Une équipe au travail dans un bureau lumineux'],
]
const DUREE_PHOTO = 5000   // une nouvelle photo toutes les 5 secondes

const champ = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 focus:border-principal focus:outline-none focus:ring-3 focus:ring-ciel'
const bouton = 'w-full rounded-xl bg-principal py-3 font-semibold text-white hover:bg-principal-fonce disabled:opacity-60'
const lien = 'font-semibold text-principal hover:underline'
const boutonPlein = `${bouton} inline-flex items-center justify-center gap-2`

// Un champ avec son icône à gauche
function Champ({ icone, ...props }) {
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400">{icone}</span>
      <input {...props} className={`${champ} pl-10`} />
    </span>
  )
}

// Les trois atouts, sous la phrase d'accroche : chacun avec son icône dans une pastille de couleur
const ATOUTS = [
  [<IconeDocument taille={18} />, 'bg-blue-500/25 text-blue-200', 'CV lu en entier', 'pas seulement des mots-clés'],
  [<IconeBouclier taille={18} />, 'bg-emerald-500/25 text-emerald-200', "Preuves à l'appui", 'chaque critère est justifié'],
  [<IconeCadeau taille={18} />, 'bg-amber-400/25 text-amber-200', '100 % gratuit', 'pour les candidats'],
]

// Le panneau de gauche : les photos qui défilent, le logo et la phrase d'accroche
function Vitrine() {
  const [photo, setPhoto] = useState(0)
  useEffect(() => {
    const minuteur = setInterval(() => setPhoto((p) => (p + 1) % PHOTOS.length), DUREE_PHOTO)
    return () => clearInterval(minuteur)
  }, [photo])   // un clic sur un point relance le compte à rebours
  return (
    <div className="relative flex min-h-[380px] flex-col overflow-hidden bg-marine px-[max(16px,env(safe-area-inset-left))] py-6 text-white md:min-h-full md:py-10">
      <div className="absolute inset-0" aria-hidden="true">
        {PHOTOS.map(([src], i) => (
          <div key={src} className={`diapo absolute inset-0 bg-cover bg-[center_30%] ${i === photo ? 'visible' : ''}`} style={{ backgroundImage: `url(${src})` }} />
        ))}
      </div>
      {/* le voile bleu marine : le texte reste lisible sur toutes les photos */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(11,31,68,.78) 0%, rgba(11,31,68,.25) 38%, rgba(11,31,68,.35) 55%, rgba(7,21,47,.95) 100%), linear-gradient(90deg, rgba(11,31,68,.55), rgba(11,31,68,0) 70%)' }} />
      <div className="relative ml-auto flex w-full max-w-xl flex-1 flex-col justify-between gap-6">
        <Logo taille={44} clair slogan />
        <div className="grid gap-3.5">
          <h1 className="text-[27px] font-extrabold leading-tight text-balance md:text-4xl">
            Vous cherchez un emploi&nbsp;? <span className="text-or">Ou le bon talent&nbsp;?</span>
          </h1>
          <p className="max-w-md text-[#c9d6f6] md:text-base">RecrutSmart met en relation candidats et recruteurs : l'IA lit chaque CV et montre pourquoi un profil correspond.</p>
          <div className="flex gap-1.5">
            {PHOTOS.map(([, alt], i) => (
              <button key={alt} type="button" onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1} : ${alt}`}
                className={`h-2 rounded transition-all ${i === photo ? 'w-6 bg-or' : 'w-2 bg-white/45'}`} />
            ))}
          </div>
          <div className="hidden flex-wrap gap-x-6 gap-y-3 text-[13px] text-[#c9d6f6] md:flex">
            {ATOUTS.map(([icone, teinte, titre, texte]) => (
              <span key={titre} className="flex items-center gap-2.5">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl backdrop-blur-sm ${teinte}`}>{icone}</span>
                <span><b className="block font-titre text-[15px] text-white">{titre}</b>{texte}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function CarteRole({ choisi, onChoisir, titre, texte, icone, teinte }) {
  return (
    <button type="button" onClick={onChoisir} aria-pressed={choisi}
      className={`grid grid-cols-[52px_1fr_20px] items-center gap-3.5 rounded-2xl border-2 p-4 text-left ${choisi ? 'border-principal bg-ciel-pale' : 'border-slate-200 bg-white hover:border-blue-200'}`}>
      <span className={`grid h-13 w-13 place-items-center rounded-2xl ${teinte}`}>{icone}</span>
      <span><b className="block font-titre text-base">{titre}</b><span className="text-sm text-slate-600">{texte}</span></span>
      <span className={`h-5 w-5 rounded-full ${choisi ? 'border-[6px] border-principal' : 'border-2 border-slate-300'}`} />
    </button>
  )
}

export default function Connexion() {
  // L'étape est dans l'adresse (/?etape=role…) : « Retour » et « Suivant » du navigateur passent d'une étape à l'autre
  const [parametres, setParametres] = useSearchParams()
  const etape = parametres.get('etape') || 'connexion'   // 'connexion' | 'role' | 'infos' | 'oubli' | 'code'
  const setEtape = (e) => setParametres(e === 'connexion' ? {} : { etape: e })
  const [code, setCode] = useState('')
  const [form, setForm] = useState({ role: 'candidat', prenom: '', nom: '', lieu_residence: '', entreprise: '', site_web: '', email: '', mdp: '' })
  const [lieux, setLieux] = useState([])
  const [erreur, setErreur] = useState('')
  const [info, setInfo] = useState('')
  const [chargement, setChargement] = useState(false)

  // Les suggestions de lieux de résidence (la liste qui se déroule)
  useEffect(() => {
    supabase.from('lieux_residence').select('nom').order('nom').then(({ data }) => setLieux(data || []))
  }, [])

  const changer = (cle) => (e) => setForm({ ...form, [cle]: e.target.value })
  const aller = (e) => { setEtape(e); setErreur(''); setInfo('') }
  const recruteur = form.role === 'recruteur'

  async function seConnecter(e) {
    e.preventDefault()
    setErreur(''); setInfo(''); setChargement(true)
    const { error } = await supabase.auth.signInWithPassword({ email: form.email.trim(), password: form.mdp })
    if (error) setErreur(traduire(error.message))
    setChargement(false)
  }

  // Mot de passe oublié, étape 1 : l'adresse e-mail → Supabase envoie un e-mail avec un code (et un lien)
  async function envoyerCode(e) {
    e?.preventDefault()
    setErreur(''); setInfo(''); setChargement(true)
    const { error } = await supabase.auth.resetPasswordForEmail(form.email.trim(), { redirectTo: window.location.origin })
    setChargement(false)
    if (error) return setErreur(traduire(error.message))
    setCode(''); setEtape('code')
    setInfo(`Si un compte existe avec l'adresse ${form.email.trim()}, un e-mail vient de partir avec un code. Pensez à regarder dans les indésirables.`)
  }

  // Étape 2 : le code reçu → Supabase vérifie, puis la page « nouveau mot de passe » s'ouvre
  async function verifierCode(e) {
    e.preventDefault()
    setErreur(''); setChargement(true)
    try { sessionStorage.setItem('recuperation_mdp', 'oui') } catch { /* rien */ }   // pour ouvrir la page du nouveau mot de passe
    const { error } = await supabase.auth.verifyOtp({ email: form.email.trim(), token: code.trim(), type: 'recovery' })
    setChargement(false)
    if (error) {
      try { sessionStorage.removeItem('recuperation_mdp') } catch { /* rien */ }
      setErreur(/expired|invalid/i.test(error.message) ? 'Code incorrect ou expiré. Vérifiez-le, ou demandez un nouveau code.' : traduire(error.message))
      return
    }
    window.dispatchEvent(new Event('recuperation-mot-de-passe'))
  }

  async function creerCompte(e) {
    e.preventDefault()
    setErreur(''); setInfo(''); setChargement(true)
    const { data, error } = await supabase.auth.signUp({
      email: form.email.trim(),
      password: form.mdp,
      options: {
        data: {
          role: form.role, prenom: form.prenom, nom: form.nom, lieu_residence: form.lieu_residence,
          entreprise: recruteur ? form.entreprise : '',
          site_web: recruteur ? form.site_web : '',
        },
      },
    })
    if (error) setErreur(traduire(error.message))
    // Adresse déjà utilisée : quand la confirmation par e-mail est activée, Supabase ne renvoie pas d'erreur
    // (pour ne pas révéler qui est inscrit) mais un compte sans « identité ». Aucun compte n'a été créé : on le dit.
    else if (data.user && data.user.identities?.length === 0) setErreur('Un compte existe déjà avec cette adresse e-mail. Connectez-vous, ou utilisez une autre adresse.')
    else if (!data.session) { aller('connexion'); setInfo('Compte créé ! Confirmez votre adresse e-mail (lien reçu par e-mail), puis connectez-vous.') }
    setChargement(false)
  }

  const messages = (
    <>
      {erreur && <p className="mb-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{erreur}</p>}
      {info && <p className="mb-3 rounded-xl bg-green-50 px-3.5 py-2.5 text-sm text-green-800">{info}</p>}
    </>
  )

  return (
    <div className="grid min-h-full md:grid-cols-[1.05fr_1fr]">
      <Vitrine />
      <div className="grid items-center bg-white px-[max(16px,env(safe-area-inset-right))] py-8 md:py-10">
        <div className="mx-auto w-full max-w-[420px]">
          {etape === 'connexion' && (
            <>
              <h2 className="flex items-center gap-2.5 text-[26px] font-bold">Bon retour parmi nous <MainSalut taille={32} /></h2>
              <p className="mb-6 text-slate-600">Connectez-vous pour retrouver votre espace.</p>
              {messages}
              <form onSubmit={seConnecter} className="grid gap-4">
                <label className="grid gap-1.5 text-sm font-semibold">Adresse e-mail
                  <Champ icone={<IconeMail />} required type="email" autoComplete="email" placeholder="vous@exemple.com" value={form.email} onChange={changer('email')} /></label>
                <label className="grid gap-1.5 text-sm font-semibold">Mot de passe
                  <ChampMotDePasse className={champ} required autoComplete="current-password" placeholder="Votre mot de passe" value={form.mdp} onChange={changer('mdp')} /></label>
                <div className="-mt-1 text-right text-sm"><button type="button" onClick={() => aller('oubli')} className={lien}>Mot de passe oublié ?</button></div>
                <button disabled={chargement} className={boutonPlein}>{chargement ? 'Connexion…' : <>Se connecter <IconeFleche /></>}</button>
              </form>
              <p className="mt-6 text-center text-slate-600">Pas encore de compte ? <button type="button" onClick={() => aller('role')} className={lien}>Créer un compte</button></p>
              <p className="mt-3 text-center text-sm"><button type="button" onClick={ouvrirInstallation} className="inline-flex items-center gap-1.5 font-semibold text-slate-500 hover:text-principal"><IconeTelecharger /> Installer l'application</button></p>
            </>
          )}

          {etape === 'oubli' && (
            <>
              <button type="button" onClick={() => aller('connexion')} className="mb-4 text-slate-600 hover:text-marine">← Retour à la connexion</button>
              <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-amber-600"><IconeCadenas taille={22} /></span>
              <h2 className="text-[26px] font-bold">Mot de passe oublié ?</h2>
              <p className="mb-6 text-slate-600">Écrivez l'adresse e-mail de votre compte : vous allez recevoir un code pour choisir un nouveau mot de passe.</p>
              {messages}
              <form onSubmit={envoyerCode} className="grid gap-4">
                <label className="grid gap-1.5 text-sm font-semibold">Adresse e-mail
                  <Champ icone={<IconeMail />} required type="email" autoComplete="email" autoFocus placeholder="vous@exemple.com" value={form.email} onChange={changer('email')} /></label>
                <button disabled={chargement} className={boutonPlein}>{chargement ? 'Envoi…' : <><IconeMail />Recevoir le code</>}</button>
              </form>
            </>
          )}

          {etape === 'code' && (
            <>
              <button type="button" onClick={() => aller('oubli')} className="mb-4 text-slate-600 hover:text-marine">← Changer d'adresse e-mail</button>
              <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-600"><IconeMail taille={22} /></span>
              <h2 className="text-[26px] font-bold">Vérifiez vos e-mails</h2>
              <p className="mb-6 text-slate-600">Tapez le code reçu par e-mail. Vous pouvez aussi simplement cliquer sur le lien de l'e-mail.</p>
              {messages}
              <form onSubmit={verifierCode} className="grid gap-4">
                <label className="grid gap-1.5 text-sm font-semibold">Code reçu par e-mail
                  <input required inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={10} placeholder="123456" value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className={`${champ} text-center font-titre text-2xl tracking-[0.4em]`} /></label>
                <button disabled={chargement || code.length < 6} className={boutonPlein}>{chargement ? 'Vérification…' : <><IconeValider />Valider le code</>}</button>
              </form>
              <p className="mt-6 text-center text-slate-600">Rien reçu ? <button type="button" onClick={envoyerCode} className={lien}>Renvoyer un code</button></p>
            </>
          )}

          {etape === 'role' && (
            <>
              <button type="button" onClick={() => aller('connexion')} className="mb-4 text-slate-600 hover:text-marine">← Retour à la connexion</button>
              <div className="mb-5 flex gap-1.5"><span className="h-1 flex-1 rounded bg-principal" /><span className="h-1 flex-1 rounded bg-slate-200" /></div>
              <h2 className="text-[26px] font-bold">Créer un compte <span className="text-principal">en 2 minutes</span></h2>
              <p className="mb-5 text-slate-600">Étape 1 sur 2 · Vous êtes…</p>
              <div className="mb-5 grid gap-3">
                <CarteRole choisi={!recruteur} onChoisir={() => setForm({ ...form, role: 'candidat' })} titre="Candidat" teinte="bg-blue-100 text-blue-600"
                  texte="Je cherche un emploi ou un stage. Je dépose mon CV, les recruteurs me trouvent."
                  icone={<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></svg>} />
                <CarteRole choisi={recruteur} onChoisir={() => setForm({ ...form, role: 'recruteur' })} titre="Recruteur" teinte="bg-violet-100 text-violet-600"
                  texte="Je cherche le bon profil. Je décris le poste, l'IA lit les CV pour moi."
                  icone={<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></svg>} />
              </div>
              <button type="button" onClick={() => aller('infos')} className={boutonPlein}>Continuer <IconeFleche /></button>
              <p className="mt-6 text-center text-slate-600">Déjà un compte ? <button type="button" onClick={() => aller('connexion')} className={lien}>Se connecter</button></p>
            </>
          )}

          {etape === 'infos' && (
            <>
              <button type="button" onClick={() => aller('role')} className="mb-4 text-slate-600 hover:text-marine">← Changer de type de compte</button>
              <div className="mb-5 flex gap-1.5"><span className="h-1 flex-1 rounded bg-principal" /><span className="h-1 flex-1 rounded bg-principal" /></div>
              <h2 className="text-[26px] font-bold">{recruteur ? 'Votre compte recruteur' : 'Votre compte candidat'}</h2>
              <p className="mb-5 text-slate-600">Étape 2 sur 2 · {recruteur ? 'Vous pourrez chercher des candidats dès la création du compte.' : 'Vous déposerez votre CV juste après.'}</p>
              {messages}
              <form onSubmit={creerCompte} className="grid gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-sm font-semibold">Nom<Champ icone={<IconePersonne />} required placeholder="Kouassi" value={form.nom} onChange={changer('nom')} /></label>
                  <label className="grid gap-1.5 text-sm font-semibold">Prénoms<Champ icone={<IconePersonne />} required placeholder="Marie Ange" value={form.prenom} onChange={changer('prenom')} /></label>
                </div>
                <label className="grid gap-1.5 text-sm font-semibold">Lieu de résidence
                  <Champ icone={<IconeLieu />} required list="lieux" placeholder="Choisissez ou tapez votre commune" value={form.lieu_residence} onChange={changer('lieu_residence')} />
                  <span className="text-xs font-normal text-slate-500">Une commune d'Abidjan ou une autre ville : vous pouvez aussi taper librement.</span>
                </label>
                <datalist id="lieux">{lieux.map((l) => <option key={l.nom} value={l.nom} />)}</datalist>
                {recruteur && (
                  <>
                    <label className="grid gap-1.5 text-sm font-semibold">Entreprise<Champ icone={<IconeEntreprise />} required placeholder="Nom de votre entreprise" value={form.entreprise} onChange={changer('entreprise')} /></label>
                    <label className="grid gap-1.5 text-sm font-semibold">Site web <span className="font-normal text-slate-500">(facultatif)</span><Champ icone={<IconeGlobe />} placeholder="www.entreprise.ci" value={form.site_web} onChange={changer('site_web')} /></label>
                  </>
                )}
                <label className="grid gap-1.5 text-sm font-semibold">Adresse e-mail<Champ icone={<IconeMail />} required type="email" autoComplete="email" placeholder="vous@exemple.com" value={form.email} onChange={changer('email')} /></label>
                <label className="grid gap-1.5 text-sm font-semibold">Mot de passe<ChampMotDePasse className={champ} required minLength={6} autoComplete="new-password" placeholder="6 caractères au moins" value={form.mdp} onChange={changer('mdp')} /></label>
                <button disabled={chargement} className={boutonPlein}>{chargement ? 'Création…' : <><IconeValider />{recruteur ? 'Créer mon compte recruteur' : 'Créer mon compte candidat'}</>}</button>
              </form>
              <p className="mt-6 text-center text-slate-600">Déjà un compte ? <button type="button" onClick={() => aller('connexion')} className={lien}>Se connecter</button></p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
