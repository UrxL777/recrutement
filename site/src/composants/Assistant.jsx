// L'assistant de RecrutSmart : la discussion avec l'agent, à part de la recherche.
// Démarche :
//   - un bouton flottant (en bas à droite) ouvre le panneau ; le panneau a sa propre adresse (?assistant=…) :
//     assistant=liste (mes conversations), assistant=nouvelle, assistant=12 (une conversation).
//     « Retour » du navigateur ferme le panneau ou revient à l'écran précédent, sans sortir de l'application.
//   - les conversations sont gardées en base (lues ici avec Supabase, chacun ne voit que les siennes) ;
//     elles disparaissent 30 jours après leur dernier message, ou quand on les supprime
//   - un message part au serveur (/assistant), qui l'enregistre, fait répondre l'agent et enregistre sa réponse.
//     Recruteur : s'il demande des candidats, l'agent lance la vraie recherche (la même que « Rechercher ») et répond
//     avec ses vrais résultats ; pendant ce temps, une phrase dit qu'il lit les CV (cela peut prendre une minute)
//   - candidat : le CV déposé mais pas encore publié (gardé par le navigateur) est envoyé avec la question,
//     pour que l'agent le lise aussi
//   - les réponses sont mises en forme comme dans Open Data (react-markdown : listes, gras ; pas de trait, pas de tableau)
//   - le message en cours d'écriture est gardé (rien ne se perd)
// Le nom de l'agent : NOM_ASSISTANT ci-dessous (et le même dans ia/assistant.py).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { appelerServeur, supabase } from '../supabase'
import { garderMessageEnCours, lireBrouillon, lireMessageEnCours } from './brouillon'
import { IconeBulle, IconeCarrePlus, IconeCroix, IconeEnvoyer, IconeEtincelle, IconeListe, IconePoubelle } from './Icones'

export const NOM_ASSISTANT = 'Matchy'   // de « match » : il fait correspondre un poste et un candidat

const SUGGESTIONS = {
  recruteur: ['Trouvez-moi un comptable qui habite à Cocody', 'Pourquoi ces candidats sont-ils sortis ?', 'Lequel a le plus d\'expérience ?'],
  candidat: ['Comment être trouvé plus vite par les recruteurs ?', 'Que dois-je améliorer dans mon CV ?', 'Mes compétences sont-elles bien visibles ?'],
}

// Les réponses de l'agent : les mêmes règles d'affichage que dans Open Data
const MISE_EN_FORME = {
  hr: () => null,
  h1: ({ children }) => <p className="mt-3 mb-1 font-bold">{children}</p>,
  h2: ({ children }) => <p className="mt-3 mb-1 font-bold">{children}</p>,
  h3: ({ children }) => <p className="mt-2 mb-1 font-semibold">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-marine">{children}</strong>,
  ul: ({ children }) => <ul className="my-1 ml-4 list-disc space-y-0.5">{children}</ul>,
  ol: ({ children }) => <ol className="my-1 ml-4 list-decimal space-y-0.5">{children}</ol>,
  p: ({ children }) => <p className="mb-1.5 last:mb-0">{children}</p>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer" className="text-principal underline">{children}</a>,
  pre: ({ children }) => <pre className="my-1 overflow-x-auto rounded bg-ciel-pale p-2 font-mono text-xs whitespace-pre-wrap">{children}</pre>,
  code: ({ className, children }) => (className || String(children).includes('\n'))
    ? <code className="font-mono">{children}</code>
    : <code className="rounded bg-ciel-pale px-1 py-0.5 font-mono text-[0.85em]">{children}</code>,
  table: ({ children }) => <div className="my-2 overflow-x-auto"><table className="w-full border-collapse text-xs">{children}</table></div>,
  th: ({ children }) => <th className="border border-slate-200 bg-ciel-pale px-2 py-1 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border border-slate-200 px-2 py-1">{children}</td>,
}

function quand(date) {
  const d = new Date(date)
  const aujourdhui = new Date().toDateString() === d.toDateString()
  return aujourdhui ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

export default function Assistant({ profil, masquer = false }) {   // masquer : le bouton s'efface (une messagerie est ouverte)
  const [parametres, setParametres] = useSearchParams()
  const ecran = parametres.get('assistant')          // null (fermé) | 'liste' | 'nouvelle' | un numéro
  const conversationId = Number(ecran) || null

  // Change l'écran du panneau sans toucher au reste de l'adresse (onglet…) ; remplacer = sans nouvelle étape
  const allerVers = useCallback((valeur, remplacer = false) => {
    setParametres((avant) => {
      const suite = new URLSearchParams(avant)
      if (valeur) suite.set('assistant', String(valeur)); else suite.delete('assistant')
      return suite
    }, { replace: remplacer })
  }, [setParametres])

  const [conversations, setConversations] = useState([])
  const [messages, setMessages] = useState([])
  const [saisie, setSaisie] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [long, setLong] = useState(false)   // la réponse tarde : l'agent est sans doute en train de lire les CV
  const [erreur, setErreur] = useState('')
  const bas = useRef(null)
  const cleSaisie = `assistant_${conversationId || 'nouvelle'}`

  const chargerConversations = useCallback(async () => {
    const { data } = await supabase.from('conversations_assistant').select('id, titre, mis_a_jour_le')
      .order('mis_a_jour_le', { ascending: false })
    setConversations(data || [])
  }, [])

  useEffect(() => { chargerConversations() }, [ecran, chargerConversations])

  // La conversation ouverte : ses messages, relus dans la base, et le message en cours d'écriture
  useEffect(() => {
    setErreur(''); setSaisie(lireMessageEnCours(cleSaisie))
    if (!conversationId) { setMessages([]); return }
    let annule = false
    supabase.from('messages_assistant').select('id, role, contenu, cree_le').eq('conversation_id', conversationId)
      .order('cree_le').then(({ data }) => {
        if (annule) return
        if (!data?.length) { allerVers('liste', true); return }   // effacée (30 jours) ou supprimée
        setMessages(data)
      })
    return () => { annule = true }
  }, [conversationId, cleSaisie, allerVers])

  useEffect(() => { if (bas.current) bas.current.scrollTop = bas.current.scrollHeight }, [messages, occupe])

  async function envoyer(texte = saisie) {
    const message = texte.trim()
    if (!message || occupe) return
    setErreur(''); setOccupe(true); setLong(false)
    const minuteur = setTimeout(() => setLong(true), 4000)
    setMessages((avant) => [...avant, { id: `envoi-${Date.now()}`, role: 'utilisateur', contenu: message }])
    setSaisie(''); garderMessageEnCours(cleSaisie, '')
    try {
      const brouillon = profil.role === 'candidat' ? (await lireBrouillon(`cv_depose_${profil.id}`))?.texte : null
      const reponse = await appelerServeur('/assistant', { message, conversation_id: conversationId, brouillon_cv: brouillon || null })
      setMessages((avant) => [...avant, { id: `reponse-${Date.now()}`, role: 'assistant', contenu: reponse.reponse }])
      if (!conversationId) allerVers(reponse.conversation_id, true)   // la nouvelle conversation a maintenant son adresse
      chargerConversations()
    } catch (e) {
      setErreur(e.message)
      setSaisie(message); garderMessageEnCours(cleSaisie, message)   // le message n'est pas perdu : on peut le renvoyer
      setMessages((avant) => avant.filter((m) => !String(m.id).startsWith('envoi-') || m.contenu !== message))
    }
    clearTimeout(minuteur)
    setOccupe(false); setLong(false)
  }

  async function supprimer(id) {
    await supabase.from('conversations_assistant').delete().eq('id', id)
    setConversations((avant) => avant.filter((c) => c.id !== id))
    if (id === conversationId) allerVers('liste', true)
  }

  if (!ecran) {
    if (masquer) return null
    return (
      <button type="button" onClick={() => allerVers(conversations.length ? 'liste' : 'nouvelle')}
        className="fixed right-4 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 inline-flex items-center gap-2 rounded-full bg-marine px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-900/20 hover:bg-marine-clair sm:right-6 sm:bottom-6">
        <span className="text-or"><IconeEtincelle taille={18} /></span>Demander à {NOM_ASSISTANT}
      </button>
    )
  }

  const titre = conversations.find((c) => c.id === conversationId)?.titre
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-marine/20 sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) allerVers(null) }}>
      <section aria-label={`Discussion avec ${NOM_ASSISTANT}`}
        className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl sm:max-w-md sm:rounded-2xl">
        {/* L'en-tête : le nom de l'agent, mes conversations, nouvelle conversation, fermer */}
        <header className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5 pt-[calc(10px+env(safe-area-inset-top))] sm:pt-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-marine text-or"><IconeEtincelle taille={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-marine">{NOM_ASSISTANT}</p>
            <p className="truncate text-xs text-slate-500">{ecran === 'liste' ? 'Mes conversations' : titre || "L'assistant de RecrutSmart"}</p>
          </div>
          <button type="button" title="Mes conversations" onClick={() => allerVers('liste')} className="rounded-lg p-2 text-slate-600 hover:bg-ciel"><IconeListe taille={18} /></button>
          <button type="button" title="Nouvelle conversation" onClick={() => allerVers('nouvelle')} className="rounded-lg p-2 text-slate-600 hover:bg-ciel"><IconeCarrePlus taille={18} /></button>
          <button type="button" title="Fermer" onClick={() => allerVers(null)} className="rounded-lg p-2 text-slate-600 hover:bg-ciel"><IconeCroix taille={18} /></button>
        </header>

        {ecran === 'liste' ? (
          // Mes conversations : les plus récentes en haut ; chacune disparaît 30 jours après son dernier message
          <div className="flex-1 overflow-y-auto p-3">
            <button type="button" onClick={() => allerVers('nouvelle')}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-principal px-4 py-2.5 text-sm font-semibold text-white hover:bg-principal-fonce">
              <IconeCarrePlus />Nouvelle conversation
            </button>
            {conversations.length === 0 && <p className="px-2 py-6 text-center text-sm text-slate-500">Aucune conversation pour le moment.</p>}
            <ul className="space-y-1">
              {conversations.map((c) => (
                <li key={c.id} className="group flex items-center gap-1 rounded-xl hover:bg-ciel-pale">
                  <button type="button" onClick={() => allerVers(c.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5 text-left">
                    <span className="text-principal"><IconeBulle /></span>
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{c.titre}</span>
                    <span className="shrink-0 text-xs text-slate-400">{quand(c.mis_a_jour_le)}</span>
                  </button>
                  <button type="button" title="Supprimer cette conversation" onClick={() => supprimer(c.id)}
                    className="mr-1 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><IconePoubelle /></button>
                </li>
              ))}
            </ul>
            <p className="mt-4 px-2 text-center text-xs text-slate-400">Les conversations s'effacent 30 jours après leur dernier message.</p>
          </div>
        ) : (
          <>
            {/* Les messages */}
            <div ref={bas} className="flex-1 space-y-3 overflow-y-auto p-3" style={{ overscrollBehaviorY: 'contain' }}>
              {messages.length === 0 && !occupe && (
                <div className="px-1 pt-4">
                  <p className="text-sm text-slate-700">
                    Bonjour {profil.prenom}, je suis {NOM_ASSISTANT}.{' '}
                    {profil.role === 'recruteur'
                      ? 'Je vous aide à formuler vos recherches et à comprendre leurs résultats.'
                      : 'Je lis votre CV et je vous conseille pour que les recruteurs vous trouvent plus vite.'}
                  </p>
                  <div className="mt-3 flex flex-col items-start gap-2">
                    {SUGGESTIONS[profil.role === 'recruteur' ? 'recruteur' : 'candidat'].map((s) => (
                      <button key={s} type="button" onClick={() => envoyer(s)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-left text-sm text-marine-clair hover:border-principal hover:text-principal">{s}</button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m) => m.role === 'utilisateur' ? (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-ciel px-3 py-2 text-sm whitespace-pre-wrap text-slate-800">{m.contenu}</p>
                </div>
              ) : (
                <div key={m.id} className="max-w-[95%] text-sm text-slate-800">
                  <p className="mb-1 text-xs font-semibold text-marine">{NOM_ASSISTANT}</p>
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={MISE_EN_FORME}>{m.contenu}</ReactMarkdown>
                </div>
              ))}
              {occupe && (
                <div className="flex items-center gap-1 px-1 py-2" aria-label={`${NOM_ASSISTANT} écrit`}>
                  {[0, 150, 300].map((d) => <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-principal" style={{ animationDelay: `${d}ms` }} />)}
                  {long && profil.role === 'recruteur' && <span className="ml-2 text-xs text-slate-500">Si vous demandez des candidats, je lis les CV : cela peut prendre une minute.</span>}
                </div>
              )}
            </div>

            {erreur && <p role="alert" className="mx-3 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{erreur}</p>}

            {/* La saisie : Entrée envoie (Maj + Entrée : nouvelle ligne) */}
            <form onSubmit={(e) => { e.preventDefault(); envoyer() }} className="border-t border-slate-200 p-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
              <div className="flex items-end gap-2">
                <textarea value={saisie} rows={1} placeholder={`Écrivez à ${NOM_ASSISTANT}…`}
                  onChange={(e) => { setSaisie(e.target.value); garderMessageEnCours(cleSaisie, e.target.value) }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 640px)').matches) { e.preventDefault(); envoyer() } }}
                  className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-base focus:border-principal focus:outline-none sm:text-sm" />
                <button disabled={occupe || !saisie.trim()} title="Envoyer"
                  className="rounded-xl bg-principal p-2.5 text-white hover:bg-principal-fonce disabled:opacity-40"><IconeEnvoyer /></button>
              </div>
              <p className="mt-2 text-center text-xs text-slate-400">{NOM_ASSISTANT} est une IA et peut se tromper.</p>
            </form>
          </>
        )}
      </section>
    </div>
  )
}
