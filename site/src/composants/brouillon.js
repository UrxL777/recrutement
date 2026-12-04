// Le travail en cours est gardé dans le navigateur, pour qu'il ne se perde jamais :
// on part sur une autre page (le fichier ouvert, un autre site), le téléphone ferme l'application en arrière-plan,
// la page est rechargée… au retour, tout est comme on l'a laissé.
// Démarche :
//   - le CV déposé mais pas encore publié (le fichier lui-même, son texte et sa fiche) va dans IndexedDB,
//     la petite base du navigateur qui sait garder un fichier entier ; il est effacé à la publication ou à l'annulation
//   - un message en cours d'écriture va dans sessionStorage (le temps de l'onglet), une entrée par conversation
// Rien de tout cela ne quitte l'ordinateur : c'est seulement une mémoire locale.

const BASE = 'recrutsmart', TABLE = 'brouillons'

function ouvrirBase() {
  return new Promise((resoudre, rejeter) => {
    const demande = indexedDB.open(BASE, 1)
    demande.onupgradeneeded = () => demande.result.createObjectStore(TABLE)
    demande.onsuccess = () => resoudre(demande.result)
    demande.onerror = () => rejeter(demande.error)
  })
}

async function operation(mode, action) {
  const base = await ouvrirBase()
  return new Promise((resoudre, rejeter) => {
    const transaction = base.transaction(TABLE, mode)
    const demande = action(transaction.objectStore(TABLE))
    transaction.oncomplete = () => { base.close(); resoudre(demande?.result) }
    transaction.onerror = () => { base.close(); rejeter(transaction.error) }
  })
}

// En cas de souci (navigation privée, stockage bloqué), on continue simplement sans mémoire
export const lireBrouillon = (cle) => operation('readonly', (t) => t.get(cle)).catch(() => undefined)
export const garderBrouillon = (cle, valeur) => operation('readwrite', (t) => t.put(valeur, cle)).catch(() => undefined)
export const effacerBrouillon = (cle) => operation('readwrite', (t) => t.delete(cle)).catch(() => undefined)

// Le message en cours d'écriture dans une conversation
const cleMessage = (conversation) => `message_en_cours_${conversation}`
export function lireMessageEnCours(conversation) {
  try { return sessionStorage.getItem(cleMessage(conversation)) || '' } catch { return '' }
}
export function garderMessageEnCours(conversation, texte) {
  try {
    if (texte) sessionStorage.setItem(cleMessage(conversation), texte)
    else sessionStorage.removeItem(cleMessage(conversation))
  } catch { /* stockage indisponible */ }
}
