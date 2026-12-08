// Le champ « mot de passe », le même partout (connexion, inscription, nouveau mot de passe).
// Démarche : le cadenas à gauche, et à droite un bouton œil qui affiche ou cache ce qui est écrit
// (pour vérifier qu'on n'a pas fait de faute de frappe). Le bouton est de type « button » : il n'envoie pas le formulaire.
import { useState } from 'react'
import { IconeCadenas, IconeOeil, IconeOeilBarre } from './Icones'

export default function ChampMotDePasse({ className = '', ...props }) {
  const [visible, setVisible] = useState(false)
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"><IconeCadenas /></span>
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pl-10 pr-11`} />
      <button type="button" onClick={() => setVisible(!visible)}
        aria-label={visible ? 'Cacher le mot de passe' : 'Afficher le mot de passe'} title={visible ? 'Cacher le mot de passe' : 'Afficher le mot de passe'}
        className="absolute top-1/2 right-2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-ciel hover:text-principal">
        {visible ? <IconeOeilBarre taille={18} /> : <IconeOeil taille={18} />}
      </button>
    </span>
  )
}
