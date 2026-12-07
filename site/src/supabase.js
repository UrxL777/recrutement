// La connexion à Supabase (clé publique) et l'appel au serveur IA (Python) :
// une réponse d'un bloc (appelerServeur), ou en direct, étape par étape (appelerServeurEnDirect, pour la recherche)
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

const API_URL = import.meta.env.VITE_API_URL

// Appelle une route du serveur IA, avec le jeton de l'utilisateur connecté (le serveur vérifie qui appelle)
export async function appelerServeur(route, corps) {
  const { data: { session } } = await supabase.auth.getSession()
  let reponse
  try {
    reponse = await fetch(`${API_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify(corps),
    })
  } catch {
    throw new Error('Le serveur IA ne répond pas. Est-il bien lancé ?')
  }
  const donnees = await reponse.json().catch(() => ({}))
  if (!reponse.ok) throw new Error(donnees.detail || 'Le serveur a rencontré une erreur.')
  return donnees
}

// Comme appelerServeur, mais la réponse arrive en direct, une ligne JSON à la fois :
// {"etape": "..."} est passé à surEtape au moment où le serveur commence l'étape ; {"resultat": {...}} est rendu à la fin
export async function appelerServeurEnDirect(route, corps, surEtape) {
  const { data: { session } } = await supabase.auth.getSession()
  let reponse
  try {
    reponse = await fetch(`${API_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify(corps),
    })
  } catch {
    throw new Error('Le serveur IA ne répond pas. Est-il bien lancé ?')
  }
  if (!reponse.ok || !reponse.body) {
    const donnees = await reponse.json().catch(() => ({}))
    throw new Error(donnees.detail || 'Le serveur a rencontré une erreur.')
  }
  const lecteur = reponse.body.getReader()
  const decodeur = new TextDecoder()
  let reste = ''
  for (;;) {
    const { value, done } = await lecteur.read()
    reste += decodeur.decode(value || new Uint8Array(), { stream: !done })
    const lignes = reste.split('\n')
    reste = done ? '' : lignes.pop()      // la dernière ligne peut être coupée : on attend la suite
    for (const ligne of lignes) {
      if (!ligne.trim()) continue
      const message = JSON.parse(ligne)
      if (message.etape) surEtape(message.etape)
      if (message.erreur) throw new Error(message.erreur)
      if (message.resultat) return message.resultat
    }
    if (done) throw new Error('La recherche a été interrompue. Relancez-la.')
  }
}

// Ouvre un CV du stockage privé avec un lien temporaire (valable 10 minutes)
export async function ouvrirCv(chemin) {
  const fenetre = window.open('', '_blank')   // ouverte tout de suite, sinon le navigateur la bloque
  const { data, error } = await supabase.storage.from('cvs').createSignedUrl(chemin, 600)
  if (error) { fenetre?.close(); throw new Error("Impossible d'ouvrir le CV.") }
  if (fenetre) fenetre.location = data.signedUrl
}
