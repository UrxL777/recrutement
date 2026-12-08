// L'espace candidat, dans le cadre commun (CadreEspace : haut de page, menu, pied de page), comme la maquette validée.
// Sur ordinateur, il s'ouvre sur l'accueil (AccueilEspace : comment ça marche, raccourcis) ; sur téléphone, directement sur Mon CV.
// Puis trois onglets :
//   1. Mon CV : déposer → l'IA lit le CV (/preparer-cv, rien n'est enregistré) → vérifier la fiche → « Publier mon CV »
//      (/publier-cv). Une fois publié : un bloc compact (Voir mon CV, Voir ma fiche, Mettre à jour mon CV)
//   2. Offres reçues : les offres des recruteurs (table contacts, statut en_attente) ; Accepter ou Refuser
//      (fonction repondre_offre). Accepter ouvre la conversation.
//   3. Mes candidatures : les offres acceptées, chacune avec sa conversation (composant Messagerie)
// La fiche d'identité (FicheIdentite) est la même pour le candidat et pour le recruteur.
// Le candidat voit d'abord le RÉSUMÉ de son CV en phrases (ResumeCv, écrit par l'IA au dépôt) ;
// « Voir le détail / corriger » montre la fiche complète et une zone où il corrige ou complète le résumé.
import { useCallback, useEffect, useRef, useState } from 'react'
import { appelerServeur, ouvrirCv, supabase } from '../supabase'
import { extraireTexte, TAILLE_MAX_MO, typeDuFichier } from '../extraction'
import { useNavigationEspace } from '../composants/navigationEspace'
import Assistant from '../composants/Assistant'
import { ICONES } from '../composants/Onglets'
import CadreEspace, { useEcranLarge } from '../composants/CadreEspace'
import AccueilEspace from '../composants/AccueilEspace'
import { IconeBulle, IconeCandidatures, IconeCroix, IconeDocument, IconeEnvoyer, IconeFiche, IconeMiseAJour, IconeOeil, IconeOffre, IconeRecommencer, IconeValider, MainSalut, TitrePage } from '../composants/Icones'
import Messagerie, { Avatar, dateCourte } from '../composants/Messagerie'
import { effacerBrouillon, garderBrouillon, lireBrouillon } from '../composants/brouillon'

const bouton = 'inline-flex items-center gap-2 rounded-xl bg-principal px-5 py-2.5 font-semibold text-white shadow-sm shadow-blue-200 hover:bg-principal-fonce disabled:opacity-60'
const boutonClair = 'inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 font-medium hover:border-blue-200 hover:bg-ciel-pale'
const boutonRouge = 'inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-5 py-2.5 font-semibold text-red-700 hover:bg-red-50'

// Une durée en années → « 4 mois », « 1 an », « 3 ans et 2 mois »
export function dureeLisible(annees) {
  const total = Math.round(Number(annees) * 12)
  const ans = Math.floor(total / 12), mois = total % 12
  const morceaux = []
  if (ans) morceaux.push(`${ans} an${ans > 1 ? 's' : ''}`)
  if (mois || !ans) morceaux.push(`${mois} mois`)
  return morceaux.join(' et ')
}

// L'âge : calculé à partir de la date de naissance, sinon l'âge écrit dans le CV
export function ageDe(fiche) {
  if (fiche.date_naissance) {
    const naissance = new Date(fiche.date_naissance), jour = new Date()
    let age = jour.getFullYear() - naissance.getFullYear()
    if (jour < new Date(jour.getFullYear(), naissance.getMonth(), naissance.getDate())) age -= 1
    return age
  }
  return fiche.age ?? null
}

// « Conseiller Clientèle chez Prudential Belife (4 mois) : accueil des clients ; suivi des contrats »
function texteExperience(x) {
  let texte = x.poste + (x.entreprise ? ` chez ${x.entreprise}` : '')
  if (x.duree != null) texte += ` (${dureeLisible(x.duree)})`
  else if (x.periode) texte += ` (${x.periode})`
  if (x.missions?.length) texte += ` : ${x.missions.join(' ; ')}`   // ses missions, écrites sous le poste
  return texte
}

// Une période écrite avec ses propres parenthèses : « Fév. 2025 – Nov. 2025 (en cours) » → « Fév. 2025 – Nov. 2025, en cours »
// (sinon on aurait des parenthèses dans des parenthèses)
const sansParentheses = (t) => t && t.replace(/\s*\(([^)]*)\)/g, ', $1')

// « Licence 3 Économie (Université FHB, 2019 – 2022) »
function texteFormation(f) {
  const precisions = [f.etablissement, sansParentheses(f.periode)].filter(Boolean).join(', ')
  return f.intitule + (precisions ? ` (${precisions})` : '')
}
function texteCertification(c) {
  const precisions = [c.organisme, sansParentheses(c.periode)].filter(Boolean).join(', ')
  return c.intitule + (precisions ? ` (${precisions})` : '')
}
// « Tableau de bord des ventes (Power BI, Excel) »
function texteProjet(p) {
  return p.titre + (p.outils?.length ? ` (${p.outils.join(', ')})` : '')
}

// Le résumé du CV : nom, puis métier · âge · expérience · lieu (calculés), puis les phrases écrites par l'IA.
// « Voir le détail / corriger » : la zone pour corriger ou compléter le résumé, et la fiche complète.
function ResumeCv({ fiche, profil, resume, onResume, onEnregistrer, enregistrement }) {
  const [detail, setDetail] = useState(!fiche.resume)     // sans résumé (ancien CV) : la fiche s'affiche directement
  const age = ageDe(fiche)
  const nom = [fiche.prenom || profil?.prenom, fiche.nom || profil?.nom].filter(Boolean).join(' ')
  const infos = [fiche.titre, age != null && `${age} ans`,
    fiche.annees_experience != null && `${dureeLisible(fiche.annees_experience)} d'expérience`,
    fiche.localisation || profil?.lieu_residence].filter(Boolean)
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Résumé de votre CV</h3>
      <p className="text-lg font-bold text-marine">{nom}</p>
      {infos.length > 0 && <p className="text-sm text-slate-600">{infos.join(' · ')}</p>}
      {resume
        ? <div className="mt-3 space-y-2 leading-relaxed text-slate-700">{resume.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>
        : <p className="mt-3 text-sm text-slate-500">Votre résumé sera écrit à la prochaine mise à jour de votre CV.</p>}
      <button onClick={() => setDetail(!detail)} className="mt-4 text-sm font-semibold text-principal hover:underline">
        {detail ? 'Masquer le détail' : 'Voir le détail / corriger'}
      </button>
      {detail && (
        <div className="mt-3 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold">Corrigez ou complétez votre résumé avec vos propres phrases</span>
            <span className="block text-xs text-slate-500">Les recruteurs pourront aussi vous trouver grâce à ce que vous écrivez ici.</span>
            <textarea value={resume || ''} onChange={(e) => onResume(e.target.value)} rows={7}
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm focus:border-principal focus:outline-none focus:ring-3 focus:ring-ciel" />
          </label>
          {onEnregistrer && (
            <button onClick={onEnregistrer} disabled={enregistrement} className={bouton}><IconeValider />{enregistrement ? 'Enregistrement…' : 'Enregistrer mes corrections'}</button>
          )}
          <FicheIdentite fiche={fiche} profil={profil} />
        </div>
      )}
    </section>
  )
}

function Ligne({ titre, children }) {
  return (
    <p className="py-1">
      <span className="font-semibold">{titre} : </span>
      <span className="text-slate-700">{children}</span>
    </p>
  )
}

// La fiche d'identité du CV : une ligne par information utile, seulement ce qui est dans le CV
export function FicheIdentite({ fiche, profil }) {
  const age = ageDe(fiche)
  const experiences = fiche.experiences || []
  const liens = fiche.liens || []
  const formations = fiche.formations || [], certifications = fiche.certifications || [], projets = fiche.projets || []
  const competences = fiche.competences || [], langues = fiche.langues || []
  // Le surplus, avec la disponibilité tout à la fin
  const autres = [...(fiche.autres_informations || fiche.rubriques || [])]
    .sort((a, b) => /disponib/i.test(a.titre) - /disponib/i.test(b.titre))
  // Le nom complet tel qu'il est écrit dans le CV ; celui de l'inscription seulement si le CV ne le donne pas
  const nom = fiche.nom || profil?.nom, prenoms = fiche.prenom || profil?.prenom
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Fiche d'identité du CV</h3>
      {/* 1. L'essentiel, dans le même ordre pour tous les candidats (pas dans l'ordre du CV) :
             identité, domaine, formations et certifications, puis localisation et contact */}
      <Ligne titre="Nom">{nom || 'Non mentionné dans le CV'}</Ligne>
      <Ligne titre="Prénoms">{prenoms || 'Non mentionné dans le CV'}</Ligne>
      <Ligne titre="Âge">{age != null ? `${age} ans` : 'Non mentionné dans le CV'}</Ligne>
      {fiche.titre && <Ligne titre="Domaine">{fiche.titre}</Ligne>}
      {formations.length > 0 && <Ligne titre={formations.length > 1 ? 'Formations' : 'Formation'}>{formations.map(texteFormation).join(', ')}</Ligne>}
      {certifications.length > 0 && <Ligne titre={certifications.length > 1 ? 'Certifications' : 'Certification'}>{certifications.map(texteCertification).join(', ')}</Ligne>}
      {(fiche.localisation || profil?.lieu_residence) && <Ligne titre="Localisation">{fiche.localisation || profil.lieu_residence}</Ligne>}
      {fiche.telephone && <Ligne titre={fiche.telephone.includes(' / ') ? 'Téléphones' : 'Téléphone'}>{fiche.telephone}</Ligne>}
      {fiche.email && <Ligne titre="E-mail">{fiche.email}</Ligne>}
      {liens.length > 0 && (
        <Ligne titre={liens.length > 1 ? 'Liens' : 'Lien'}>
          {liens.map((l, i) => (
            <span key={l.url}>{i > 0 && ', '}
              <a href={l.url} target="_blank" rel="noreferrer" className="text-principal underline">{l.url.replace(/^https?:\/\//, '')}</a>
            </span>
          ))}
        </Ligne>
      )}
      {/* 2. La suite : expériences, projets, compétences, langues, puis le surplus (centres d'intérêt, disponibilité en dernier) */}
      <div className="mt-3 border-t border-slate-100 pt-3">
        {experiences.length > 0 && <Ligne titre="Expériences">{experiences.map(texteExperience).join(', ')}</Ligne>}
        {projets.length > 0 && <Ligne titre={projets.length > 1 ? 'Projets' : 'Projet'}>{projets.map(texteProjet).join(', ')}</Ligne>}
        {competences.length > 0 && <Ligne titre="Compétences">{competences.join(', ')}</Ligne>}
        {langues.length > 0 && <Ligne titre={langues.length > 1 ? 'Langues' : 'Langue'}>{langues.map((l) => l.langue + (l.niveau ? ` (${l.niveau})` : '')).join(', ')}</Ligne>}
        {autres.map((r) => <Ligne key={r.titre} titre={r.titre}>{r.contenu}</Ligne>)}
      </div>
    </div>
  )
}

// La zone de dépôt : un clic ou un glisser-déposer
function Depot({ onFichier, dejaUnCv, occupe, champFichier }) {
  const [survol, setSurvol] = useState(false)
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setSurvol(true) }}
      onDragLeave={() => setSurvol(false)}
      onDrop={(e) => { e.preventDefault(); setSurvol(false); if (!occupe && e.dataTransfer.files[0]) onFichier(e.dataTransfer.files[0]) }}
      className={`block rounded-2xl border-2 border-dashed p-8 text-center transition ${occupe ? 'cursor-wait opacity-60' : 'cursor-pointer hover:border-principal'} ${survol ? 'border-principal bg-blue-50' : 'border-slate-300 bg-white'}`}>
      <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blue-500 to-principal text-white shadow-md shadow-blue-200"><IconeMiseAJour taille={26} /></span>
      <p className="font-titre text-lg font-bold">Déposer votre CV</p>
      <p className="mt-1 text-sm text-slate-500">Cliquez ici ou glissez votre fichier. PDF ou Word (.docx), {TAILLE_MAX_MO} Mo maximum.</p>
      {dejaUnCv && (
        <p className="mx-auto mt-3 max-w-xl text-sm text-principal-fonce">
          Vous pouvez à tout moment déposer un nouveau CV en cliquant ici : une nouvelle fiche d'identité sera créée à partir de ce fichier.
        </p>
      )}
      <input ref={champFichier} type="file" accept=".pdf,.docx" className="hidden" disabled={occupe}
        onChange={(e) => { if (e.target.files[0]) onFichier(e.target.files[0]); e.target.value = '' }} />
    </label>
  )
}

// Le suivi d'une candidature, vu par le candidat
const STATUTS = {
  accepte: ['Acceptée', 'bg-ciel text-marine-clair'],
  entretien_planifie: ['Entretien planifié', 'bg-amber-50 text-amber-700'],
  retenu: ['Retenu', 'bg-green-50 text-green-700'],
  non_retenu: ['Non retenu', 'bg-red-50 text-red-700'],
}
const initiales = (texte) => (texte || '?').split(/\s+/).map((m) => m[0]).join('').slice(0, 2).toUpperCase()
const entreprise = (o) => o.recruteur?.entreprise || `${o.recruteur?.prenom ?? ''} ${o.recruteur?.nom ?? ''}`.trim() || 'Un recruteur'
const dateEntretien = (iso) => iso && new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

// ── 1. Mon CV ──
function MonCv({ profil, offres, candidatures, allerA }) {
  const [chargement, setChargement] = useState(true)
  const [cv, setCv] = useState(null)                  // le CV publié (s'il existe)
  const [fichePubliee, setFichePubliee] = useState(null)
  const [ficheOuverte, setFicheOuverte] = useState(false)
  const [resumePublie, setResumePublie] = useState('')   // le résumé publié, tel que le candidat le corrige
  const [enregistrement, setEnregistrement] = useState(false)
  const [miseAJour, setMiseAJour] = useState(false)   // « Mettre à jour mon CV » : la zone de dépôt réapparaît
  const [apercu, setApercu] = useState(null)          // la fiche du CV déposé, pas encore publiée
  const [fichier, setFichier] = useState(null)
  const [texte, setTexte] = useState('')
  const [occupe, setOccupe] = useState('')            // '' | 'lecture' | 'publication'
  const [erreur, setErreur] = useState('')
  const [message, setMessage] = useState('')
  const champFichier = useRef(null)

  // Le CV déposé mais pas encore publié est gardé dans le navigateur (composants/brouillon.js) :
  // on le retrouve en revenant, même si la page a été rechargée ou l'application fermée entre-temps
  const cleBrouillon = `cv_depose_${profil.id}`

  useEffect(() => {
    async function charger() {
      const { data: actif } = await supabase.from('cvs').select('*').eq('candidat_id', profil.id).eq('actif', true).maybeSingle()
      if (actif) {
        const { data } = await supabase.from('fiches_cv').select('*').eq('cv_id', actif.id).maybeSingle()
        if (data) { setCv(actif); setFichePubliee(data); setResumePublie(data.resume || '') }
      }
      const enCours = await lireBrouillon(cleBrouillon)
      if (enCours?.fichier && enCours?.apercu) {
        setFichier(enCours.fichier); setTexte(enCours.texte || ''); setApercu(enCours.apercu); setMiseAJour(Boolean(enCours.miseAJour))
      }
      setChargement(false)
    }
    charger()
  }, [profil.id, cleBrouillon])

  // Déposer : extraire le texte, puis l'IA analyse le CV (rien n'est enregistré)
  async function deposer(nouveau) {
    setErreur(''); setMessage('')
    if (!typeDuFichier(nouveau)) return setErreur('Format non accepté : déposez un PDF ou un fichier Word (.docx).')
    if (nouveau.size > TAILLE_MAX_MO * 1024 * 1024) return setErreur(`Fichier trop lourd : ${TAILLE_MAX_MO} Mo maximum.`)
    setOccupe('lecture')
    try {
      const extrait = await extraireTexte(nouveau)
      if (extrait.length < 50) throw new Error("Nous n'avons pas pu lire de texte dans ce fichier. S'il s'agit d'un scan (une image), déposez un PDF texte ou un Word.")
      const { fiche } = await appelerServeur('/preparer-cv', { texte: extrait })
      setFichier(nouveau); setTexte(extrait); setApercu(fiche)
      garderBrouillon(cleBrouillon, { fichier: nouveau, texte: extrait, apercu: fiche, miseAJour })
    } catch (e) {
      setErreur(e.message)
    }
    setOccupe('')
  }

  // Publier : le fichier, la ligne du CV, puis le serveur enregistre tout et supprime l'ancien CV
  async function publier() {
    setErreur(''); setMessage(''); setOccupe('publication')
    try {
      const nomPropre = fichier.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_')
      const chemin = `${profil.id}/${Date.now()}_${nomPropre}`
      const envoi = await supabase.storage.from('cvs').upload(chemin, fichier, { contentType: fichier.type || undefined })
      if (envoi.error) throw new Error(`L'envoi du fichier a échoué : ${envoi.error.message}`)
      const { data: nouveau, error } = await supabase.from('cvs').insert({
        candidat_id: profil.id, nom_fichier: fichier.name, type_fichier: typeDuFichier(fichier), taille: fichier.size,
        chemin_stockage: chemin, texte_complet: texte, actif: false,
      }).select().single()
      if (error) { await supabase.storage.from('cvs').remove([chemin]); throw new Error(`L'enregistrement du CV a échoué : ${error.message}`) }
      const { fiche } = await appelerServeur('/publier-cv', { cv_id: nouveau.id, fiche: apercu })
      setCv({ ...nouveau, actif: true, cree_le: new Date().toISOString() }); setFichePubliee(fiche); setResumePublie(fiche.resume || '')
      setApercu(null); setFichier(null); setTexte(''); setMiseAJour(false); setFicheOuverte(false)
      effacerBrouillon(cleBrouillon)
      setMessage('Votre CV est publié : les recruteurs peuvent maintenant vous trouver.')
    } catch (e) {
      setErreur(e.message)
    }
    setOccupe('')
  }

  // Le résumé du CV pas encore publié, corrigé par le candidat : gardé avec le brouillon
  function corrigerApercu(resume) {
    const fiche = { ...apercu, resume, resume_modifie: true }
    setApercu(fiche)
    garderBrouillon(cleBrouillon, { fichier, texte, apercu: fiche, miseAJour })
  }

  // Le résumé du CV publié, corrigé : enregistré directement (la date change : les recherches le relisent)
  async function enregistrerResume() {
    setErreur(''); setMessage(''); setEnregistrement(true)
    const changes = { resume: resumePublie.trim() || null, resume_modifie: true, analyse_le: new Date().toISOString() }
    const { error } = await supabase.from('fiches_cv').update(changes).eq('cv_id', cv.id)
    setEnregistrement(false)
    if (error) return setErreur(`Vos corrections n'ont pas pu être enregistrées : ${error.message}`)
    setFichePubliee({ ...fichePubliee, ...changes })
    setMessage('Vos corrections sont enregistrées.')
  }

  // Voir le CV déposé, pas encore publié : le fichier est ouvert depuis l'ordinateur, rien n'est envoyé
  function voirFichierDepose() {
    const adresse = URL.createObjectURL(fichier)
    window.open(adresse, '_blank')
    setTimeout(() => URL.revokeObjectURL(adresse), 60000)
  }

  function annuler() { setApercu(null); setFichier(null); setTexte(''); setErreur(''); setMessage(''); effacerBrouillon(cleBrouillon) }

  if (chargement) return <p className="py-24 text-center text-slate-500">Chargement…</p>
  const publie = cv && fichePubliee
  const montrerDepot = !apercu && (!publie || miseAJour)

  return (
    <div>
      {/* sur ordinateur, le bonjour est dans le haut de page bleu marine */}
      <h1 className="mb-1 flex items-center gap-2.5 text-2xl font-bold sm:hidden">Bonjour {profil.prenom} <MainSalut /></h1>
      <p className="mb-6 text-slate-600">{publie ? 'Votre CV est en ligne : les recruteurs vous trouvent grâce à tout son contenu.' : "Déposez votre CV : il est lu et rangé en fiche. Rien n'est publié avant votre accord."}</p>

      {montrerDepot && <Depot onFichier={deposer} dejaUnCv={Boolean(publie)} occupe={Boolean(occupe)} champFichier={champFichier} />}
      {montrerDepot && publie && !occupe && <button onClick={() => setMiseAJour(false)} className="mt-3 text-sm font-semibold text-principal hover:underline">Annuler la mise à jour</button>}

      {occupe && (
        <p className="mt-6 flex items-center gap-3 rounded-xl bg-ciel px-4 py-3 text-marine-clair">
          <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-[3px] border-white border-t-principal" aria-hidden="true" />
          {occupe === 'lecture' ? "Lecture de votre CV : l'IA range vos informations (quelques secondes)…" : 'Publication de votre CV…'}
        </p>
      )}
      {erreur && <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {message && <p className="mt-6 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">{message}</p>}

      {/* Le CV déposé, pas encore publié : la fiche à vérifier */}
      {apercu && !occupe && (
        <section className="mt-2">
          <p className="mb-4 rounded-xl bg-ciel px-4 py-3 text-sm text-marine-clair">Rien n'est encore enregistré. Si c'est juste, publiez votre CV. Sinon, corrigez le résumé (« Voir le détail / corriger ») ou redéposez votre CV.</p>
          <ResumeCv fiche={apercu} profil={profil} resume={apercu.resume} onResume={corrigerApercu} />
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={publier} className={bouton}><IconeEnvoyer />Publier mon CV</button>
            <button onClick={voirFichierDepose} className={boutonClair}><span className="text-blue-600"><IconeOeil /></span>Voir le fichier déposé</button>
            <button onClick={() => champFichier.current?.click()} className={boutonClair}><span className="text-amber-600"><IconeRecommencer /></span>Redéposer</button>
            <button onClick={annuler} className={boutonClair}><span className="text-slate-500"><IconeCroix /></span>Annuler</button>
          </div>
          <input ref={champFichier} type="file" accept=".pdf,.docx" className="hidden" onChange={(e) => { if (e.target.files[0]) deposer(e.target.files[0]); e.target.value = '' }} />
        </section>
      )}

      {/* Le CV publié : un bloc compact */}
      {publie && !apercu && !miseAJour && !occupe && (
        <>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="h-1.5 bg-gradient-to-r from-principal via-violet-500 to-or" aria-hidden="true" />
            <div className="p-5">
            <div className="grid grid-cols-[auto_1fr] items-center gap-3.5">
              <span className="grid h-14 w-12 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-principal text-white shadow-sm shadow-blue-200"><IconeDocument taille={22} /></span>
              <div className="min-w-0">
                <b className="break-all">{cv.nom_fichier}</b> <span className="ml-1 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">Publié</span>
                <p className="text-sm text-slate-600">Publié le {new Date(cv.cree_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}{fichePubliee.titre ? ` · ${fichePubliee.titre}` : ''}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button onClick={() => ouvrirCv(cv.chemin_stockage).catch((e) => setErreur(e.message))} className={boutonClair}><span className="text-blue-600"><IconeOeil /></span>Voir mon CV</button>
              <button onClick={() => setFicheOuverte(!ficheOuverte)} className={boutonClair}><span className="text-violet-600"><IconeFiche /></span>{ficheOuverte ? 'Masquer mon résumé' : 'Voir mon résumé'}</button>
              <button onClick={() => { setMiseAJour(true); setMessage('') }} className={bouton}><IconeMiseAJour />Mettre à jour mon CV</button>
            </div>
            </div>
          </section>
          {ficheOuverte && (
            <div className="mt-4">
              <ResumeCv fiche={fichePubliee} profil={profil} resume={resumePublie} onResume={setResumePublie}
                onEnregistrer={enregistrerResume} enregistrement={enregistrement} />
            </div>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button onClick={() => allerA('offres')} className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-amber-200 hover:bg-amber-50/40">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-600"><IconeOffre taille={22} /></span>
              <span><b className="block font-titre text-2xl text-marine">{offres}</b><span className="text-sm text-slate-600">offre{offres > 1 ? 's' : ''} reçue{offres > 1 ? 's' : ''} à traiter →</span></span>
            </button>
            <button onClick={() => allerA('candidatures')} className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-200 hover:bg-emerald-50/40">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-emerald-600"><IconeCandidatures taille={22} /></span>
              <span><b className="block font-titre text-2xl text-marine">{candidatures}</b><span className="text-sm text-slate-600">candidature{candidatures > 1 ? 's' : ''} en cours →</span></span>
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// ── 2. Offres reçues ──
function OffresRecues({ offres, refusees, onRepondu }) {
  const [aRefuser, setARefuser] = useState(null)
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(null)

  async function repondre(offre, reponse) {
    setErreur(''); setOccupe(offre.id)
    const { error } = await supabase.rpc('repondre_offre', { contact_id: offre.id, reponse })
    setOccupe(null); setARefuser(null)
    if (error) return setErreur(`La réponse n'a pas pu être envoyée : ${error.message}`)
    onRepondu(offre.id, reponse)
  }

  return (
    <div>
      <TitrePage icone={<IconeOffre taille={22} />} couleur="bg-amber-100 text-amber-600" titre="Offres reçues">Des recruteurs ont trouvé votre CV et vous proposent un poste. Acceptez pour discuter avec eux.</TitrePage>
      {erreur && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {offres.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-slate-600">Aucune nouvelle offre pour le moment. Votre CV reste visible des recruteurs.</p>}
      {offres.map((o) => (
        <article key={o.id} className={`mb-3 rounded-2xl border bg-white p-5 ${o.lu ? 'border-slate-200' : 'border-blue-200 ring-3 ring-ciel'}`}>
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-600"><IconeOffre taille={20} /></span><div><h3 className="text-base font-bold">{o.poste}</h3><p className="text-sm text-slate-600">{entreprise(o)} · {o.recruteur?.prenom} {o.recruteur?.nom} · {dateCourte(o.cree_le)}</p></div></div>
            {!o.lu && <span className="self-start rounded-full bg-principal px-2.5 py-0.5 text-xs font-semibold text-white">Nouveau</span>}
          </div>
          <p className="my-3 whitespace-pre-line rounded-xl bg-fond px-4 py-3">{o.message}</p>
          {o.date_entretien && <p className="text-sm font-semibold text-amber-700">Entretien proposé : {dateEntretien(o.date_entretien)}</p>}
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button disabled={occupe === o.id} onClick={() => repondre(o, 'accepte')} className={bouton}><IconeValider />Accepter et discuter</button>
            <button disabled={occupe === o.id} onClick={() => setARefuser(o)} className={boutonRouge}><IconeCroix />Refuser</button>
          </div>
        </article>
      ))}
      {refusees.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer font-semibold text-slate-600">Offres refusées ({refusees.length})</summary>
          {refusees.map((o) => (
            <div key={o.id} className="mt-2 flex flex-wrap justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4">
              <div><b>{o.poste}</b><p className="text-sm text-slate-600">{entreprise(o)}</p></div>
              <span className="self-start rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">Refusée</span>
            </div>
          ))}
        </details>
      )}
      {/* La confirmation du refus */}
      {aRefuser && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-marine/50 p-4" onClick={(e) => e.target === e.currentTarget && setARefuser(null)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold">Refuser l'offre « {aRefuser.poste} » ?</h2>
            <p className="mt-1 text-slate-600">{entreprise(aRefuser)} sera prévenu. Vous ne pourrez plus accepter cette offre ensuite.</p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button onClick={() => setARefuser(null)} className={boutonClair}>Annuler</button>
              <button onClick={() => repondre(aRefuser, 'refuse')} className={boutonRouge}><IconeCroix />Refuser l'offre</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── L'espace candidat : les trois onglets ──
export default function EspaceCandidat({ profil }) {
  const large = useEcranLarge()   // sur ordinateur, l'espace s'ouvre sur l'accueil ; sur téléphone, directement sur Mon CV
  const { onglet, ouverte, allerA, ouvrir, fermer, ouvrirDans } = useNavigationEspace(large ? 'accueil' : 'cv')   // dans l'adresse : « Retour » marche
  const vu = onglet === 'accueil' && !large ? 'cv' : onglet   // pas d'accueil sur téléphone
  const [contacts, setContacts] = useState([])
  const [nonLus, setNonLus] = useState({})     // contact_id → nombre de messages reçus non lus

  // Les offres reçues et les candidatures, avec le recruteur ; puis les messages non lus
  const charger = useCallback(async () => {
    const { data } = await supabase.from('contacts')
      .select('*, recruteur:profils!contacts_recruteur_id_fkey(nom, prenom, entreprise)')
      .eq('candidat_id', profil.id).order('mis_a_jour_le', { ascending: false })
    setContacts(data || [])
    const { data: recus } = await supabase.from('messages').select('contact_id').eq('lu', false).neq('auteur_id', profil.id)
    const compte = {}
    ;(recus || []).forEach((m) => { compte[m.contact_id] = (compte[m.contact_id] || 0) + 1 })
    setNonLus(compte)
  }, [profil.id])

  useEffect(() => {
    charger()
    const minuteur = setInterval(charger, 20000)   // de nouvelles offres ou de nouveaux messages arrivent toutes seules
    return () => clearInterval(minuteur)
  }, [charger])

  const offres = contacts.filter((c) => c.statut === 'en_attente')
  const refusees = contacts.filter((c) => c.statut === 'refuse')
  const candidatures = contacts.filter((c) => STATUTS[c.statut])
  const nbMessages = Object.values(nonLus).reduce((a, b) => a + b, 0)

  function apresReponse(id, reponse) {
    setContacts((liste) => liste.map((c) => (c.id === id ? { ...c, statut: reponse, lu: true } : c)))
    if (reponse === 'accepte') ouvrirDans('candidatures', id)
  }

  const conversations = candidatures.map((c, i) => ({
    id: c.id, titre: c.poste, sousTitre: `${entreprise(c)} · ${c.recruteur?.prenom ?? ''} ${c.recruteur?.nom ?? ''}`,
    avatar: <Avatar texte={initiales(entreprise(c))} couleur={['#2453d6', '#0f766e', '#7c3aed', '#be185d', '#a85a07'][i % 5]} />,
    statut: STATUTS[c.statut], nonLu: nonLus[c.id] || 0, quand: dateCourte(c.mis_a_jour_le), contact: c,
  }))

  const enCours = candidatures.filter((c) => c.statut !== 'non_retenu').length
  return (
    <CadreEspace profil={profil} actif={vu} onChanger={allerA}
      menu={[
        { id: 'cv', texte: 'Mon CV', icone: ICONES.cv, teinte: 'bleu' },
        { id: 'offres', texte: 'Offres reçues', icone: ICONES.offres, teinte: 'ambre', nb: offres.filter((o) => !o.lu).length },
        { id: 'candidatures', texte: 'Mes candidatures', icone: ICONES.candidatures, teinte: 'vert', nb: nbMessages },
      ]}
      entetes={{
        accueil: [`Bonjour ${profil.prenom}, les recruteurs viennent à vous`, 'Déposez votre CV une seule fois. Les recruteurs vous trouvent et vous envoient leurs offres : vous n\'avez plus à postuler partout.'],
        cv: ['Mon CV', 'Votre CV, résumé par l\'IA. Vérifiez-le, corrigez-le, puis publiez-le.'],
        offres: ['Offres reçues', 'Des recruteurs ont trouvé votre CV et vous proposent un poste. Acceptez pour discuter avec eux.'],
        candidatures: ['Mes candidatures', 'Les offres que vous avez acceptées. Cliquez sur une candidature pour discuter avec le recruteur.'],
      }}
      accueil={{ bouton: 'Mon CV', onBouton: () => allerA('cv') }}>
      {/* L'accueil : sur ordinateur seulement */}
      <div hidden={vu !== 'accueil'}>
        <AccueilEspace role="candidat" onAller={allerA} bouton="Mon CV" onBouton={() => allerA('cv')}
          chiffres={{
            offres: offres.length ? `${offres.length} offre${offres.length > 1 ? 's' : ''} en attente` : 'Aucune offre pour le moment',
            candidatures: enCours ? `${enCours} en cours` : 'Aucune candidature pour le moment',
          }} />
      </div>
      {/* Les trois onglets restent en place (seul l'onglet choisi est visible) : en passant de l'un à l'autre,
          rien n'est rechargé ni perdu (CV déposé, fiche à vérifier, message en cours d'écriture…) */}
      <div hidden={vu !== 'cv'}><MonCv profil={profil} offres={offres.length} candidatures={candidatures.filter((c) => c.statut !== 'non_retenu').length} allerA={allerA} /></div>
      <div hidden={vu !== 'offres'}><OffresRecues offres={offres} refusees={refusees} onRepondu={apresReponse} /></div>
      <div hidden={vu !== 'candidatures'}>
        <TitrePage icone={<IconeBulle taille={22} />} couleur="bg-emerald-100 text-emerald-600" titre="Mes candidatures">Les offres que vous avez acceptées. Cliquez sur une candidature pour discuter avec le recruteur.</TitrePage>
        <Messagerie moi={profil.id} conversations={conversations} ouverte={ouverte} onOuvrir={ouvrir} onFermer={fermer}
          vide="Aucune candidature pour le moment. Acceptez une offre reçue pour discuter avec le recruteur."
          onMessagesLus={charger}
          offre={(c) => ({ titre: `Offre reçue · ${c.contact.poste}`, texte: c.contact.message, entretien: dateEntretien(c.contact.date_entretien), quand: dateCourte(c.contact.cree_le) })}
          peutEcrire={(c) => c.contact.statut !== 'non_retenu'} />
      </div>
      <Assistant profil={profil} masquer={!!ouverte} />
    </CadreEspace>
  )
}
