// « Mot de passe oublié ? » : l'utilisateur a cliqué sur le lien reçu par e-mail.
// Supabase l'a reconnecté le temps de choisir un nouveau mot de passe (événement PASSWORD_RECOVERY) :
// il en écrit un nouveau, deux fois, puis il arrive dans son espace.
import { useState } from 'react'
import { supabase } from '../supabase'
import Logo from '../composants/Logo'
import { IconeCadenas, IconeValider } from '../composants/Icones'

const champ = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pl-10 focus:border-principal focus:outline-none focus:ring-3 focus:ring-ciel'

export default function NouveauMotDePasse({ onTermine }) {
  const [mdp, setMdp] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(false)

  async function enregistrer(e) {
    e.preventDefault()
    setErreur('')
    if (mdp.length < 6) return setErreur('Le mot de passe doit contenir au moins 6 caractères.')
    if (mdp !== confirmation) return setErreur('Les deux mots de passe ne sont pas identiques.')
    setOccupe(true)
    const { error } = await supabase.auth.updateUser({ password: mdp })
    setOccupe(false)
    if (error) return setErreur(`Le mot de passe n'a pas pu être changé : ${error.message}`)
    onTermine()
  }

  const ligne = (valeur, changer, texte, auto) => (
    <label className="grid gap-1.5 text-sm font-semibold">{texte}
      <span className="relative block">
        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"><IconeCadenas /></span>
        <input required type="password" minLength={6} autoComplete={auto} value={valeur} onChange={(e) => changer(e.target.value)} className={champ} />
      </span>
    </label>
  )

  return (
    <div className="grid min-h-full place-items-center px-4 py-10">
      <form onSubmit={enregistrer} className="grid w-full max-w-md gap-4 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <Logo slogan />
        <div>
          <h1 className="text-2xl font-bold">Choisissez un nouveau mot de passe</h1>
          <p className="mt-1 text-slate-600">Il remplacera l'ancien dès que vous l'aurez enregistré.</p>
        </div>
        {ligne(mdp, setMdp, 'Nouveau mot de passe', 'new-password')}
        {ligne(confirmation, setConfirmation, 'Écrivez-le une deuxième fois', 'new-password')}
        {erreur && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{erreur}</p>}
        <button disabled={occupe} className="inline-flex items-center justify-center gap-2 rounded-xl bg-principal py-3 font-semibold text-white hover:bg-principal-fonce disabled:opacity-60">
          <IconeValider />{occupe ? 'Enregistrement…' : 'Enregistrer mon mot de passe'}
        </button>
      </form>
    </div>
  )
}
