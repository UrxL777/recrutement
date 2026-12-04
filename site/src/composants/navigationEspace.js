// L'onglet affiché et la conversation ouverte sont écrits dans l'adresse de la page :
//   /candidat?onglet=candidatures&conversation=12
// Chaque changement ajoute une étape à l'historique du navigateur : « Retour » (Alt + ←, ou le bouton du téléphone)
// revient à l'onglet précédent ou ferme la conversation, au lieu de sortir de l'application.
import { useSearchParams } from 'react-router-dom'

export function useNavigationEspace(ongletParDefaut) {
  const [parametres, setParametres] = useSearchParams()
  const onglet = parametres.get('onglet') || ongletParDefaut
  const ouverte = Number(parametres.get('conversation')) || null

  const aller = (nouvelOnglet, conversation = null) => {
    const suite = { onglet: nouvelOnglet }
    if (conversation) suite.conversation = String(conversation)
    setParametres(suite)   // une nouvelle étape dans l'historique
    window.scrollTo({ top: 0 })
  }
  return {
    onglet,
    ouverte,
    allerA: (o) => aller(o),
    ouvrir: (id) => aller(onglet, id),
    fermer: () => aller(onglet),
    ouvrirDans: (o, id) => aller(o, id),
  }
}
