// La messagerie (candidat et recruteur), comme ChatGPT ou Claude :
//   1. au départ, seulement la liste des conversations (une par offre)
//   2. un clic ouvre la conversation sur la même page ; la liste passe en colonne à gauche
//   3. un bouton réduit ou rouvre la liste ; la croix ferme la conversation (sur téléphone : « ← »)
// Démarche :
//   - les messages de la conversation ouverte sont lus dans la table messages, puis relus toutes les 8 secondes
//   - à l'ouverture, les messages reçus sont marqués comme lus (fonction marquer_messages_lus)
//   - le premier « message » affiché est l'offre elle-même (poste, message du recruteur, date d'entretien)
//   - le message en cours d'écriture est gardé par conversation (composants/brouillon.js) : on le retrouve en revenant
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { garderMessageEnCours, lireMessageEnCours } from './brouillon'

const RELECTURE_MS = 8000

export const dateCourte = (iso) => {
  if (!iso) return ''
  const d = new Date(iso), maintenant = new Date()
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === maintenant.toDateString()) return heure
  return `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} ${heure}`
}

export function Avatar({ texte, couleur = '#2453d6' }) {
  return <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: couleur }}>{texte}</span>
}

const Icone = {
  liste: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>,
  fermer: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  retour: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 6l-6 6 6 6" /></svg>,
}
const boutonIcone = 'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-ciel-pale hover:text-marine'

// conversations : [{ id, titre, sousTitre, avatar, statut: [texte, classes], nonLu, quand, apercu }]
// offre(c)   : la première bulle (titre, texte, quand)        peutEcrire(c) : la saisie est-elle ouverte ?
// actionLigne(c) : un bouton sur la ligne (ex. « CV »)        entete(c) : des boutons en haut de la conversation
export default function Messagerie({ moi, conversations, ouverte, onOuvrir, onFermer, offre, peutEcrire, actionLigne, entete, vide, onMessagesLus }) {
  const [reduite, setReduite] = useState(false)
  const [messages, setMessages] = useState([])
  const [texte, setTexte] = useState('')
  const [erreur, setErreur] = useState('')
  const fil = useRef(null)
  const conv = conversations.find((c) => c.id === ouverte)

  const charger = useCallback(async () => {
    if (!ouverte) return
    const { data, error } = await supabase.from('messages').select('*').eq('contact_id', ouverte).order('cree_le')
    if (error) { setErreur(`Les messages n'ont pas pu être lus : ${error.message}`); return }
    setMessages((avant) => (avant.length === (data || []).length && avant.at(-1)?.id === data?.at(-1)?.id ? avant : data || []))
    if ((data || []).some((m) => m.auteur_id !== moi && !m.lu)) {
      await supabase.rpc('marquer_messages_lus', { contact_id: ouverte })
      onMessagesLus?.()
    }
  }, [ouverte, moi, onMessagesLus])

  // Ouvrir une conversation : lire ses messages, puis les relire régulièrement
  useEffect(() => {
    setMessages([]); setErreur(''); setTexte(ouverte ? lireMessageEnCours(ouverte) : '')
    if (!ouverte) return
    charger()
    const minuteur = setInterval(charger, RELECTURE_MS)
    return () => clearInterval(minuteur)
  }, [ouverte, charger])

  // Toujours voir le dernier message
  useEffect(() => { if (fil.current) fil.current.scrollTop = fil.current.scrollHeight }, [messages, ouverte])

  async function envoyer(e) {
    e.preventDefault()
    const t = texte.trim()
    if (!t) return
    setTexte(''); garderMessageEnCours(ouverte, '')
    const { error } = await supabase.from('messages').insert({ contact_id: ouverte, auteur_id: moi, texte: t })
    if (error) { setErreur(`Le message n'a pas pu être envoyé : ${error.message}`); setTexte(t); garderMessageEnCours(ouverte, t); return }
    charger()
  }

  const grille = conv ? (reduite ? 'md:grid-cols-1' : 'md:grid-cols-[300px_minmax(0,1fr)]') : ''
  const premiere = conv && offre(conv)
  const ecrire = conv && peutEcrire(conv)

  return (
    <div className={`grid min-h-[520px] overflow-hidden rounded-2xl border border-slate-200 bg-white ${grille}`}>
      {/* La liste des conversations (cachée sur téléphone quand une conversation est ouverte) */}
      <div className={`min-w-0 ${conv ? 'hidden md:block md:border-r md:border-slate-200' : ''} ${conv && reduite ? 'md:hidden' : ''}`}>
        {conversations.length === 0 && <p className="px-4 py-12 text-center text-slate-500">{vide}</p>}
        {conversations.map((c) => (
          <div key={c.id} className={`flex items-center gap-2 border-b border-slate-200 pr-3 ${c.id === ouverte ? 'bg-ciel' : 'hover:bg-ciel-pale'}`}>
            <button type="button" onClick={() => onOuvrir(c.id)} className="grid min-w-0 flex-1 grid-cols-[36px_1fr] gap-2.5 p-3 text-left">
              {c.avatar}
              <span className="min-w-0">
                <span className="flex justify-between gap-2 font-semibold">
                  <span className="truncate">{c.titre}{c.nonLu > 0 && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-principal" aria-label="nouveau message" />}</span>
                  <span className="shrink-0 text-xs font-normal text-slate-400">{c.quand}</span>
                </span>
                <span className="block truncate text-[13px] text-slate-600">{c.sousTitre}</span>
                <span className={`mt-1 inline-block rounded-full px-2 py-px text-xs font-semibold ${c.statut[1]}`}>{c.statut[0]}</span>
              </span>
            </button>
            {actionLigne?.(c)}
          </div>
        ))}
      </div>

      {/* La conversation ouverte */}
      {conv && (
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2.5">
            <button type="button" onClick={() => setReduite(!reduite)} className={`${boutonIcone} hidden md:grid`} title={reduite ? 'Afficher les conversations' : 'Réduire la liste des conversations'} aria-label="Afficher ou réduire la liste">{Icone.liste}</button>
            <button type="button" onClick={onFermer} className={`${boutonIcone} md:hidden`} aria-label="Retour aux conversations">{Icone.retour}</button>
            <div className="min-w-[60%] flex-1 md:min-w-0">
              <h3 className="m-0 truncate text-[15px] font-bold">{conv.titre}</h3>
              <p className="m-0 truncate text-[13px] text-slate-600">{conv.sousTitre}</p>
            </div>
            {entete?.(conv)}
            <button type="button" onClick={() => { setReduite(false); onFermer() }} className={`${boutonIcone} hidden md:grid`} title="Fermer la conversation" aria-label="Fermer la conversation">{Icone.fermer}</button>
          </div>
          <div ref={fil} className="flex max-h-[480px] min-h-[300px] flex-1 flex-col gap-2.5 overflow-y-auto bg-ciel-pale p-4">
            {premiere && (
              <div className="max-w-[92%] self-center rounded-2xl border border-blue-200 bg-white px-3.5 py-2.5 text-sm text-marine-clair">
                <b>{premiere.titre}</b><br /><span className="whitespace-pre-line">{premiere.texte}</span>
                {premiere.entretien && <><br /><i>Entretien proposé : {premiere.entretien}</i></>}
                <span className="mt-1 block text-[11px] text-slate-400">{premiere.quand}</span>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`max-w-[78%] whitespace-pre-line rounded-2xl px-3 py-2 text-[13.5px] ${m.auteur_id === moi ? 'self-end rounded-br-sm bg-marine-clair text-white' : 'self-start rounded-bl-sm border border-slate-200 bg-white'}`}>
                {m.texte}
                <span className={`mt-0.5 block text-[11px] ${m.auteur_id === moi ? 'text-blue-200' : 'text-slate-400'}`}>{dateCourte(m.cree_le)}</span>
              </div>
            ))}
            {erreur && <p className="self-center rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
          </div>
          <form onSubmit={envoyer} className="flex gap-2 border-t border-slate-200 p-3">
            <input value={texte} onChange={(e) => { setTexte(e.target.value); garderMessageEnCours(ouverte, e.target.value) }} disabled={!ecrire} maxLength={4000}
              placeholder={ecrire ? 'Écrire un message…' : 'Conversation close'} aria-label="Message"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 focus:border-principal focus:outline-none disabled:bg-slate-50" />
            <button disabled={!ecrire || !texte.trim()} className="rounded-xl bg-principal px-4 font-semibold text-white hover:bg-principal-fonce disabled:opacity-50">Envoyer</button>
          </form>
        </div>
      )}
    </div>
  )
}
