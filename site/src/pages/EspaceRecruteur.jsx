// L'espace recruteur, dans le cadre commun (CadreEspace : haut de page, menu, pied de page), comme la maquette validée.
// Sur ordinateur, il s'ouvre sur l'accueil (AccueilEspace : comment ça marche, raccourcis) ; sur téléphone, directement sur la recherche.
// Puis trois onglets :
//   1. Rechercher : le recruteur écrit ce qu'il cherche ; le serveur IA (/rechercher) rend les candidats classés,
//      avec, pour chaque critère, la phrase d'explication de l'IA (les mots qui répondent à la recherche, entourés
//      de ** par l'IA, sont mis en valeur ; pour un CV dans une autre langue : la phrase du CV puis sa traduction entre guillemets), puis ses autres compétences (« qui pourraient vous intéresser ») ; le texte exact du CV reste vérifié par le serveur. « Voir le CV » ouvre le fichier d'origine ; « Contacter » envoie une offre (table contacts).
//      Une seule barre de recherche (comme LinkedIn) : pour chercher autre chose, on réécrit et on relance.
//      Pendant la recherche, le sablier affiche les étapes envoyées en direct par le serveur.
//      Barre vide : le bouton reste cliquable mais ne lance rien ; un message dit quoi remplir.
//      Le serveur garde l'historique des recherches et reprend un résultat récent si rien n'a changé.
//   2. Mes recrutements : une conversation par candidat contacté (composant Messagerie), le bouton « CV » sur
//      chaque ligne, et le suivi (entretien planifié, retenu, non retenu) en haut de la conversation
//   3. Vivier : tous les candidats contactés et leur CV, au même endroit
import { useCallback, useEffect, useState } from 'react'
import { appelerServeurEnDirect, ouvrirCv, supabase } from '../supabase'
import { dureeLisible } from './EspaceCandidat'
import { useNavigationEspace } from '../composants/navigationEspace'
import { ICONES as ICONES_MENU } from '../composants/Onglets'
import CadreEspace, { useEcranLarge } from '../composants/CadreEspace'
import AccueilEspace from '../composants/AccueilEspace'
import Messagerie, { Avatar, dateCourte } from '../composants/Messagerie'
import Sablier from '../composants/Sablier'
import Assistant, { NOM_ASSISTANT } from '../composants/Assistant'
import { IconeBulle, IconeCroix, IconeEnvoyer, IconeLoupe, IconeOeil, IconeValider, MainSalut, TitrePage } from '../composants/Icones'

const CLE = 'recherche_recrutsmart'
// Chaque critère : une pastille dessinée (pas d'emoji) — trouvé (vert), en partie (or), absent (gris)
const CRITERE = {
  trouve: { classes: 'bg-emerald-100 text-emerald-700', icone: <IconeValider taille={12} />, texte: 'trouvé' },
  partiel: { classes: 'bg-amber-100 text-amber-700', icone: <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>, texte: 'en partie' },
  absent: { classes: 'bg-slate-100 text-slate-400', icone: <IconeCroix taille={12} />, texte: 'absent' },
}
// La phrase de l'IA : les mots entourés de ** ** sont mis en valeur (gras, surligné d'or)
function Explication({ texte }) {
  return texte.split(/\*\*(.+?)\*\*/g).map((morceau, i) =>
    i % 2 ? <mark key={i} className="rounded bg-or/25 px-0.5 font-semibold text-marine">{morceau}</mark> : morceau)
}
// Les autres compétences du candidat (celles que les phrases ne citent pas encore), en une phrase :
// « Ruth a aussi des compétences en A, B et C, qui pourraient vous intéresser. » (5 au maximum, puis « … »)
const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function autresCompetences(r) {
  const phrases = sansAccents(r.criteres.map((c) => c.explication || '').join(' '))
  const autres = (r.fiche?.competences || []).filter((x) => typeof x === 'string' && x && !phrases.includes(sansAccents(x)))
  if (!autres.length) return null
  const sujet = r.prenom || 'Ce candidat'
  const cites = autres.slice(0, 5)        // 5 au maximum, pour garder la carte courte
  const liste = autres.length > 5 ? `${cites.join(', ')}…`
    : cites.length > 1 ? `${cites.slice(0, -1).join(', ')} et ${cites.at(-1)}` : cites[0]
  return `${sujet} a aussi des compétences en ${liste}, qui pourraient vous intéresser.`
}

const champ = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 focus:border-principal focus:outline-none focus:ring-3 focus:ring-ciel'
const bouton = 'inline-flex items-center gap-2 rounded-xl bg-principal px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-blue-200 hover:bg-principal-fonce disabled:opacity-50'
const boutonClair = 'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium hover:border-blue-200 hover:bg-ciel-pale'
const COULEURS = ['#2453d6', '#0f766e', '#7c3aed', '#be185d', '#a85a07']
const couleur = (id) => COULEURS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COULEURS.length]

// Le suivi d'une offre, vu par le recruteur
const STATUTS = {
  en_attente: ['En attente de réponse', 'bg-slate-100 text-slate-600'],
  accepte: ['A accepté', 'bg-ciel text-marine-clair'],
  refuse: ['A décliné', 'bg-red-50 text-red-700'],
  entretien_planifie: ['Entretien planifié', 'bg-amber-50 text-amber-700'],
  retenu: ['Retenu', 'bg-green-50 text-green-700'],
  non_retenu: ['Non retenu', 'bg-red-50 text-red-700'],
}
const SUIVI = ['accepte', 'entretien_planifie', 'retenu', 'non_retenu']   // ce que le recruteur peut choisir, une fois l'offre acceptée
const FILTRES = [['tous', 'Tous', () => true], ['attente', 'En attente', (s) => s === 'en_attente' || s === 'accepte'],
  ['entretien', 'Entretien', (s) => s === 'entretien_planifie'], ['retenu', 'Retenus', (s) => s === 'retenu'],
  ['non', 'Non retenus', (s) => s === 'non_retenu' || s === 'refuse']]

const IconeCv = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
function BoutonCv({ chemin, onErreur, texte = 'CV' }) {
  return (
    <button type="button" disabled={!chemin} title={chemin ? undefined : 'Ce candidat n\'a plus de CV publié'}
      onClick={() => ouvrirCv(chemin).catch((e) => onErreur(e.message))}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-marine-clair hover:border-principal hover:text-principal disabled:opacity-40">
      {IconeCv}{texte}
    </button>
  )
}

// La fenêtre « Contacter » : le poste, le message, une date d'entretien facultative
function FenetreContact({ candidat, onFermer, onEnvoye, moi }) {
  const [poste, setPoste] = useState('')
  const [message, setMessage] = useState(`Bonjour ${candidat.prenom}, votre profil correspond à notre poste. Seriez-vous disponible pour un entretien ?`)
  const [date, setDate] = useState('')
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(false)
  async function envoyer(e) {
    e.preventDefault(); setErreur(''); setOccupe(true)
    const { data, error } = await supabase.from('contacts').insert({
      recruteur_id: moi, candidat_id: candidat.candidat_id, poste: poste.trim(), message: message.trim(),
      date_entretien: date ? new Date(date).toISOString() : null,
    }).select().single()
    setOccupe(false)
    if (error) return setErreur(`L'offre n'a pas pu être envoyée : ${error.message}`)
    onEnvoye(data)
  }
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-marine/50 p-4" onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <form onSubmit={envoyer} role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="flex items-center gap-2.5 text-lg font-bold"><span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-100 text-blue-600"><IconeEnvoyer /></span>Contacter {candidat.prenom} {candidat.nom}</h2>
        <p className="mt-1 mb-4 text-slate-600">L'offre arrive dans son espace, onglet « Offres reçues ». Vous discuterez dès qu'il l'aura acceptée.</p>
        <label className="mb-3 grid gap-1.5 text-sm font-semibold">Poste proposé<input required value={poste} onChange={(e) => setPoste(e.target.value)} placeholder="Ex. Data analyst junior" className={champ} /></label>
        <label className="mb-3 grid gap-1.5 text-sm font-semibold">Message<textarea required rows={4} value={message} onChange={(e) => setMessage(e.target.value)} className={champ} /></label>
        <label className="mb-3 grid gap-1.5 text-sm font-semibold">Date d'entretien proposée <span className="font-normal text-slate-500">(facultatif)</span><input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} className={champ} /></label>
        {erreur && <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
        <div className="flex justify-end gap-2.5"><button type="button" onClick={onFermer} className={boutonClair}>Annuler</button><button disabled={occupe} className={bouton}><IconeEnvoyer />{occupe ? 'Envoi…' : "Envoyer l'offre"}</button></div>
      </form>
    </div>
  )
}

function lireMemoire() {
  try { return JSON.parse(sessionStorage.getItem(CLE)) || null } catch { return null }
}

function CarteCandidat({ r, nbCriteres, onErreur, contact, onContacter, onConversation }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <Avatar texte={`${r.prenom?.[0] ?? ''}${r.nom?.[0] ?? ''}`.toUpperCase()} couleur={couleur(r.candidat_id)} />
          <div className="min-w-0">
            <h3 className="text-lg font-bold">{r.prenom} {r.nom}</h3>
            <p className="text-slate-600">
              {r.titre || 'Domaine non précisé'} · {r.lieu_residence}
              {r.age != null && ` · ${r.age} ans`}
              {r.annees_experience != null && ` · ${dureeLisible(r.annees_experience)} d'expérience`}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-titre text-3xl font-extrabold text-marine">{r.score} %</p>
          <p className="text-xs text-slate-500">{r.nb_trouves} critère(s) sur {nbCriteres}</p>
        </div>
      </div>

      <ul className="mt-4 space-y-1.5 text-sm">
        {r.criteres.map((c) => (
          <li key={c.critere} className="flex items-start gap-2">
            <span className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full ${(CRITERE[c.statut] || CRITERE.absent).classes}`}
              title={(CRITERE[c.statut] || CRITERE.absent).texte} aria-label={(CRITERE[c.statut] || CRITERE.absent).texte}>{(CRITERE[c.statut] || CRITERE.absent).icone}</span>
            <span>
            {/* le métier écrit selon ce que dit le CV : « Développeuse Python », « Développeur Python », ou les deux formes */}
            <span className="font-medium">{c.libelle || c.critere}</span>
            {c.traduction && c.preuve ? (
              // CV dans une autre langue : la phrase du CV telle quelle, puis sa traduction entre guillemets
              <span className="text-slate-700"> : <mark className="rounded bg-or/25 px-0.5 font-semibold text-marine">{c.preuve}</mark> « {c.traduction} »</span>
            ) : c.explication ? (
              <span className="text-slate-700"> : <Explication texte={c.explication} /></span>
            ) : (
              <span className="text-slate-500"> : {c.preuve ? `« ${c.preuve} »`
                : c.statut === 'partiel' ? 'le CV le laisse supposer, sans le dire clairement' : 'non mentionné dans le CV'}</span>
            )}
            </span>
          </li>
        ))}
      </ul>

      {autresCompetences(r) && <p className="mt-3 text-sm text-slate-600">{autresCompetences(r)}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button onClick={() => ouvrirCv(r.chemin_stockage).catch((e) => onErreur(e.message))} className={boutonClair}><span className="text-blue-600"><IconeOeil /></span>Voir le CV</button>
        {contact
          ? <><span className="text-sm font-semibold text-green-700">✓ Contacté · {STATUTS[contact.statut][0]}</span><button onClick={() => onConversation(contact.id)} className={boutonClair}><span className="text-violet-600"><IconeBulle /></span>Conversation</button></>
          : <button onClick={() => onContacter(r)} className={bouton}><IconeEnvoyer />Contacter</button>}
        {r.liens.map((l) => (
          <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="rounded-full bg-ciel px-3 py-1 text-xs text-principal">
            {l.url.replace(/^https?:\/\//, '')}
          </a>
        ))}
      </div>
    </article>
  )
}

function Recherche({ prenom, contacts, onContacter, onConversation }) {
  const memoire = lireMemoire()
  // Anciennes recherches gardées par le navigateur (avant le retrait d'« Affiner ») : la demande était la 1re de la liste
  const [demande, setDemande] = useState(memoire?.demande || memoire?.messages?.[0] || '')   // la recherche affichée
  const [resultat, setResultat] = useState(memoire?.resultat || null)
  const [saisie, setSaisie] = useState(memoire?.saisie ?? memoire?.demande ?? '')            // ce qui est dans la barre
  const [chargement, setChargement] = useState(false)
  const [etapes, setEtapes] = useState([])     // le compte rendu en direct du serveur, sous le sablier
  const [vide, setVide] = useState(false)      // la barre était vide quand on a cliqué
  const [erreur, setErreur] = useState('')

  // La recherche (et ce qui est tapé dans la barre) reste affichée si on recharge la page
  useEffect(() => {
    try { sessionStorage.setItem(CLE, JSON.stringify({ demande, resultat, saisie })) } catch { /* stockage indisponible */ }
  }, [demande, resultat, saisie])

  async function chercher() {
    if (chargement) return
    const texte = saisie.trim()
    // Barre vide : on ne lance rien, on dit quoi remplir (comme dans un formulaire)
    if (!texte) { setVide(true); return }
    setErreur(''); setVide(false); setEtapes([]); setChargement(true)
    try {
      const reponse = await appelerServeurEnDirect('/rechercher', { texte },
        (etape) => setEtapes((avant) => [...avant, etape]))
      setDemande(texte)
      setResultat(reponse)
    } catch (e) {
      setErreur(e.message)     // le résultat précédent reste affiché : rien ne se perd
    }
    setChargement(false)
  }

  return (
    <div>
      {/* sur ordinateur, le bonjour et l'explication sont dans le haut de page bleu marine */}
      <h1 className="flex items-center gap-2.5 text-2xl font-bold sm:hidden">Bonjour {prenom} <MainSalut /></h1>
      <p className="mt-1 text-slate-600 sm:hidden">Trouvez le bon candidat : décrivez le profil comme à un collègue (métier, compétences, expérience, lieu, et tout autre critère). L'IA lit tous les CV et vous montre les preuves.</p>

      {/* 1. La barre de recherche : la seule. Pour chercher autre chose, on réécrit dedans et on relance */}
      <form noValidate onSubmit={(e) => { e.preventDefault(); chercher() }} className="mt-6 flex sm:mt-0 flex-col gap-3 md:flex-row md:items-start">
        <span className="relative block w-full">
          <span className="pointer-events-none absolute top-6 left-4 -translate-y-1/2 text-principal"><IconeLoupe taille={18} /></span>
          <input value={saisie} onChange={(e) => { setSaisie(e.target.value); if (vide) setVide(false) }}
            aria-invalid={vide} aria-describedby="saisie-vide"
            className={`${vide ? champ.replace('border-slate-200', 'border-red-400 ring-2 ring-red-100') : champ} pl-11`}
            placeholder="Décrivez le profil recherché…" />
          {vide && (
            <span id="saisie-vide" role="alert" className="mt-1.5 flex items-center gap-1.5 text-sm text-red-700">
              <IconeCroix taille={14} />Le champ de recherche est vide : décrivez le profil recherché pour lancer la recherche.
            </span>
          )}
        </span>
        <button disabled={chargement} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-principal px-6 py-3 font-semibold text-white shadow-sm shadow-blue-200 hover:bg-principal-fonce disabled:opacity-50">
          <IconeLoupe />{chargement ? 'Recherche…' : 'Rechercher'}
        </button>
      </form>

      {erreur && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}

      {/* Pendant la recherche : le sablier et les étapes en direct prennent la place des anciens résultats */}
      {chargement && <Sablier etapes={etapes} />}

      {resultat && !chargement && (
        <>
          {/* 2. Ce que l'agent a compris (et, si le résultat a été repris de l'historique, de quand il date) */}
          <div className="mt-8 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-violet-50/60 p-4 text-sm">
            <p className="text-slate-700"><span className="font-semibold">{prenom} : </span>{demande}</p>
            <p className="mt-1 text-principal-fonce"><span className="font-semibold">{NOM_ASSISTANT} : </span>{resultat.message}</p>
            {resultat.reprise_du && (
              <p className="mt-2 text-xs text-slate-500">
                Recherche du {new Date(resultat.reprise_du).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })}
              </p>
            )}
          </div>

          {/* 3. Les résultats (avec un avertissement si l'IA n'a pas pu lire certains CV) */}
          {resultat.avertissement && (
            <p className="mt-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{resultat.avertissement}</p>
          )}
          <h2 className="mt-8 text-lg font-semibold">
            {resultat.resultats.length ? `${resultat.resultats.length} candidat(s) trouvé(s)` : 'Aucun candidat ne correspond à ces critères pour le moment.'}
          </h2>
          <div className="mt-4 space-y-4">
            {resultat.resultats.map((r) => (
              <CarteCandidat key={r.cv_id} r={r} nbCriteres={resultat.criteres.length} onErreur={setErreur}
                contact={contacts.find((c) => c.candidat_id === r.candidat_id)} onContacter={onContacter} onConversation={onConversation} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ── L'espace recruteur : les trois onglets ──
export default function EspaceRecruteur({ profil }) {
  const large = useEcranLarge()   // sur ordinateur, l'espace s'ouvre sur l'accueil ; sur téléphone, directement sur la recherche
  const { onglet, ouverte, allerA, ouvrir, fermer, ouvrirDans } = useNavigationEspace(large ? 'accueil' : 'rechercher')   // dans l'adresse : « Retour » marche
  const vu = onglet === 'accueil' && !large ? 'rechercher' : onglet   // pas d'accueil sur téléphone
  const [contacts, setContacts] = useState([])
  const [cvs, setCvs] = useState({})           // candidat_id → { chemin, titre, annees }
  const [nonLus, setNonLus] = useState({})     // contact_id → messages reçus non lus
  const [filtre, setFiltre] = useState('tous')
  const [aContacter, setAContacter] = useState(null)
  const [erreur, setErreur] = useState('')

  // Les offres envoyées, avec le candidat, son CV actif et son domaine ; puis les messages non lus
  const charger = useCallback(async () => {
    const { data } = await supabase.from('contacts')
      .select('*, candidat:profils!contacts_candidat_id_fkey(nom, prenom, lieu_residence)')
      .eq('recruteur_id', profil.id).order('mis_a_jour_le', { ascending: false })
    setContacts(data || [])
    const ids = [...new Set((data || []).map((c) => c.candidat_id))]
    if (ids.length) {
      const { data: actifs } = await supabase.from('cvs').select('id, candidat_id, chemin_stockage').in('candidat_id', ids).eq('actif', true)
      const { data: fiches } = await supabase.from('fiches_cv').select('cv_id, titre, annees_experience').in('cv_id', (actifs || []).map((c) => c.id))
      const parCv = Object.fromEntries((fiches || []).map((f) => [f.cv_id, f]))
      setCvs(Object.fromEntries((actifs || []).map((c) => [c.candidat_id, { chemin: c.chemin_stockage, titre: parCv[c.id]?.titre, annees: parCv[c.id]?.annees_experience }])))
    }
    const { data: recus } = await supabase.from('messages').select('contact_id').eq('lu', false).neq('auteur_id', profil.id)
    const compte = {}
    ;(recus || []).forEach((m) => { compte[m.contact_id] = (compte[m.contact_id] || 0) + 1 })
    setNonLus(compte)
  }, [profil.id])

  useEffect(() => {
    charger()
    const minuteur = setInterval(charger, 20000)   // les réponses des candidats arrivent toutes seules
    return () => clearInterval(minuteur)
  }, [charger])

  async function changerStatut(contact, statut) {
    setErreur('')
    const { error } = await supabase.from('contacts').update({ statut }).eq('id', contact.id)
    if (error) return setErreur(`Le suivi n'a pas pu être changé : ${error.message}`)
    setContacts((liste) => liste.map((c) => (c.id === contact.id ? { ...c, statut } : c)))
  }
  function ouvrirConversation(id) { setFiltre('tous'); ouvrirDans('recrutements', id) }

  const nom = (c) => `${c.candidat?.prenom ?? ''} ${c.candidat?.nom ?? ''}`.trim() || 'Candidat'
  const visibles = contacts.filter((c) => FILTRES.find(([k]) => k === filtre)[2](c.statut))
  const conversations = visibles.map((c) => ({
    id: c.id, titre: nom(c), sousTitre: `${c.poste}${cvs[c.candidat_id]?.titre ? ' · ' + cvs[c.candidat_id].titre : ''}`,
    avatar: <Avatar texte={`${c.candidat?.prenom?.[0] ?? ''}${c.candidat?.nom?.[0] ?? ''}`.toUpperCase()} couleur={couleur(c.candidat_id)} />,
    statut: STATUTS[c.statut], nonLu: nonLus[c.id] || 0, quand: dateCourte(c.mis_a_jour_le), contact: c,
  }))
  const nbMessages = Object.values(nonLus).reduce((a, b) => a + b, 0)

  const repondu = contacts.filter((c) => c.statut !== 'en_attente').length
  return (
    <CadreEspace profil={profil} actif={vu} onChanger={allerA}
      menu={[
        { id: 'rechercher', texte: 'Rechercher', icone: ICONES_MENU.rechercher, teinte: 'bleu' },
        { id: 'recrutements', texte: 'Mes recrutements', icone: ICONES_MENU.recrutements, teinte: 'violet', nb: nbMessages },
        { id: 'vivier', texte: 'Vivier', icone: ICONES_MENU.vivier, teinte: 'sarcelle' },
      ]}
      entetes={{
        accueil: [`Bonjour ${profil.prenom}, trouvez le bon talent`, 'Décrivez la personne que vous cherchez, avec vos mots. L\'IA lit chaque CV et vous montre, preuves à l\'appui, les profils qui correspondent.'],
        rechercher: ['Rechercher un candidat', 'Décrivez le profil comme à un collègue (métier, compétences, expérience, lieu, et tout autre critère). L\'IA lit tous les CV et vous montre les preuves.'],
        recrutements: ['Mes recrutements', 'Une conversation par candidat contacté. « CV » ouvre son CV sans entrer dans la conversation.'],
        vivier: ['Mon vivier', 'Tous les candidats que vous avez contactés et leur CV, au même endroit.'],
      }}
      accueil={{ bouton: 'Lancer une recherche', onBouton: () => allerA('rechercher') }}>
      {/* L'accueil : sur ordinateur seulement */}
      <div hidden={vu !== 'accueil'}>
        <AccueilEspace role="recruteur" onAller={allerA} bouton="Lancer une recherche" onBouton={() => allerA('rechercher')}
          chiffres={{ rechercher: 'Nouvelle recherche', recrutements: contacts.length ? `${contacts.length} candidat${contacts.length > 1 ? 's' : ''} contacté${contacts.length > 1 ? 's' : ''}${repondu ? ` · ${repondu} réponse${repondu > 1 ? 's' : ''}` : ''}` : 'Aucun candidat contacté', vivier: `${contacts.length} CV gardé${contacts.length > 1 ? 's' : ''}` }} />
      </div>
      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}

      {/* Les trois onglets restent en place (seul l'onglet choisi est visible) : en passant de l'un à l'autre,
          rien n'est rechargé ni perdu (recherche en cours, message en cours d'écriture…) */}
      <div hidden={vu !== 'rechercher'}><Recherche prenom={profil.prenom} contacts={contacts} onContacter={setAContacter} onConversation={ouvrirConversation} /></div>

      <div hidden={vu !== 'recrutements'}>
        <TitrePage icone={<IconeBulle taille={22} />} couleur="bg-violet-100 text-violet-600" titre="Mes recrutements">Une conversation par candidat contacté. « CV » ouvre son CV sans entrer dans la conversation.</TitrePage>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {FILTRES.map(([k, t]) => (
            <button key={k} type="button" onClick={() => { setFiltre(k); if (ouverte) fermer() }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${filtre === k ? 'border-marine bg-marine text-white' : 'border-slate-200 bg-white text-slate-600'}`}>{t}</button>
          ))}
        </div>
        <Messagerie moi={profil.id} conversations={conversations} ouverte={ouverte} onOuvrir={ouvrir} onFermer={fermer}
          vide={contacts.length ? 'Aucun recrutement dans ce filtre.' : 'Aucun candidat contacté pour le moment. Lancez une recherche, puis cliquez sur « Contacter ».'}
          onMessagesLus={charger}
          offre={(c) => ({ titre: `Offre envoyée · ${c.contact.poste}`, texte: c.contact.message, entretien: c.contact.date_entretien && new Date(c.contact.date_entretien).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), quand: dateCourte(c.contact.cree_le) })}
          peutEcrire={(c) => !['en_attente', 'refuse'].includes(c.contact.statut)}
          actionLigne={(c) => <BoutonCv chemin={cvs[c.contact.candidat_id]?.chemin} onErreur={setErreur} />}
          entete={(c) => (
            <>
              <BoutonCv chemin={cvs[c.contact.candidat_id]?.chemin} onErreur={setErreur} texte="Voir le CV" />
              {SUIVI.includes(c.contact.statut)
                ? <select value={c.contact.statut} onChange={(e) => changerStatut(c.contact, e.target.value)} aria-label="Suivi du recrutement"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm">{SUIVI.map((s) => <option key={s} value={s}>{STATUTS[s][0]}</option>)}</select>
                : <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUTS[c.contact.statut][1]}`}>{STATUTS[c.contact.statut][0]}</span>}
            </>
          )} />
      </div>

      <div hidden={vu !== 'vivier'}>
        <TitrePage icone={ICONES_MENU.vivier} couleur="bg-teal-100 text-teal-600" titre="Vivier de candidats">Tous les candidats que vous avez contactés et leur CV, au même endroit.</TitrePage>
        {contacts.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-slate-600">Votre vivier est vide : les candidats que vous contactez apparaîtront ici.</p>}
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {contacts.map((c) => (
            <article key={c.id} className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2.5">
                <Avatar texte={`${c.candidat?.prenom?.[0] ?? ''}${c.candidat?.nom?.[0] ?? ''}`.toUpperCase()} couleur={couleur(c.candidat_id)} />
                <div className="min-w-0"><h3 className="truncate font-bold">{nom(c)}</h3><p className="truncate text-sm text-slate-600">{cvs[c.candidat_id]?.titre || 'Domaine non précisé'}</p></div>
              </div>
              <p className="text-sm text-slate-600">{c.candidat?.lieu_residence}{cvs[c.candidat_id]?.annees != null && ` · ${dureeLisible(cvs[c.candidat_id].annees)} d'expérience`}</p>
              <p className="text-sm text-slate-600">Poste : {c.poste}</p>
              <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUTS[c.statut][1]}`}>{STATUTS[c.statut][0]}</span>
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <button disabled={!cvs[c.candidat_id]?.chemin} onClick={() => ouvrirCv(cvs[c.candidat_id].chemin).catch((e) => setErreur(e.message))} className={bouton}><IconeOeil />Voir le CV</button>
                <button onClick={() => ouvrirConversation(c.id)} className={boutonClair}><span className="text-violet-600"><IconeBulle /></span>Conversation</button>
              </div>
            </article>
          ))}
        </div>
      </div>

      {aContacter && <FenetreContact candidat={aContacter} moi={profil.id} onFermer={() => setAContacter(null)}
        onEnvoye={() => { setAContacter(null); charger() }} />}
      <Assistant profil={profil} masquer={!!ouverte} />
    </CadreEspace>
  )
}
