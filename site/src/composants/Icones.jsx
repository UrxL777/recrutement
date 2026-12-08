// Les icônes de l'application (SVG dessinés, pas des emojis) : elles prennent la couleur du texte (currentColor)
const Svg = ({ taille = 16, children }) => (
  <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">{children}</svg>
)

export const IconeOeil = (p) => <Svg {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Svg>
export const IconeOeilBarre = (p) => <Svg {...p}><path d="M9.9 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6M6.6 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" /></Svg>
export const IconeFiche = (p) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M6 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14 9h4M14 13h4" /></Svg>
export const IconeMiseAJour = (p) => <Svg {...p}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M5 20h14" /></Svg>
export const IconeDocument = (p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></Svg>
export const IconeEnvoyer = (p) => <Svg {...p}><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4z" /></Svg>
export const IconeValider = (p) => <Svg {...p}><path d="M20 6L9 17l-5-5" /></Svg>
export const IconeCroix = (p) => <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>
export const IconeBulle = (p) => <Svg {...p}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></Svg>
export const IconeRecommencer = (p) => <Svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Svg>
export const IconeLoupe = (p) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></Svg>
export const IconeOffre = (p) => <Svg {...p}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></Svg>
export const IconeCandidatures = (p) => <Svg {...p}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></Svg>
export const IconeAffiner = (p) => <Svg {...p}><path d="M4 6h16M7 12h10M10 18h4" /></Svg>

export const IconeCerveau = (p) => <Svg {...p}><path d="M9.5 3a3 3 0 0 0-3 3 3 3 0 0 0-2.5 4.6A3.5 3.5 0 0 0 6 17a3 3 0 0 0 3.5 4 2.5 2.5 0 0 0 2.5-2.5V5.5A2.5 2.5 0 0 0 9.5 3z" /><path d="M14.5 3a3 3 0 0 1 3 3 3 3 0 0 1 2.5 4.6A3.5 3.5 0 0 1 18 17a3 3 0 0 1-3.5 4 2.5 2.5 0 0 1-2.5-2.5" /><path d="M9 9.5h1.5M14.5 9.5H16M8.5 14H10M14 14h1.5" /></Svg>
export const IconeMail = (p) => <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></Svg>
export const IconeCadenas = (p) => <Svg {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Svg>
export const IconePersonne = (p) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></Svg>
export const IconeLieu = (p) => <Svg {...p}><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></Svg>
export const IconeEntreprise = (p) => <Svg {...p}><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4" /></Svg>
export const IconeGlobe = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Svg>
export const IconeFleche = (p) => <Svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
export const IconeBouclier = (p) => <Svg {...p}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></Svg>
export const IconeCadeau = (p) => <Svg {...p}><rect x="3" y="8" width="18" height="5" rx="1" /><path d="M5 13v8h14v-8M12 8v13M12 8S10.5 3 8 3.5 6.5 8 12 8zM12 8s1.5-5 4-4.5S17.5 8 12 8z" /></Svg>
export const IconeEtincelle = (p) => <Svg {...p}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></Svg>

export const IconePartager = (p) => <Svg {...p}><path d="M12 15V3M8 7l4-4 4 4" /><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" /></Svg>
export const IconePoubelle = (p) => <Svg {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>
export const IconeListe = (p) => <Svg {...p}><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" /></Svg>
export const IconeCarrePlus = (p) => <Svg {...p}><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></Svg>
export const IconeTelecharger = (p) => <Svg {...p}><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 21h14" /></Svg>
export const IconeEcranInstaller = (p) => <Svg {...p}><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4M12 7v6M9.5 10.5L12 13l2.5-2.5" /></Svg>

// Un titre de page : l'icône dans une pastille colorée, le titre et la phrase d'explication.
// Sur téléphone seulement : sur ordinateur, le titre est dans le haut de page bleu marine (CadreEspace.jsx).
export function TitrePage({ icone, couleur = 'bg-ciel text-principal', titre, children }) {
  return (
    <div className="mb-6 flex items-start gap-3.5 sm:hidden">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${couleur}`}>{icone}</span>
      <div className="min-w-0">
        <h1 className="text-2xl font-bold">{titre}</h1>
        {children && <p className="mt-0.5 text-slate-600">{children}</p>}
      </div>
    </div>
  )
}

// La main qui salue (comme 👋🏾), dessinée : peau brun chocolat, contour plus foncé, petits traits de mouvement.
// Elle salue à l'arrivée sur la page, puis de nouveau quand la souris passe dessus.
const PEAU = '#8d5524', CONTOUR = '#4e2a12', PLI = '#6b3d1a'
function FormeMain(props) {
  // quatre doigts longs, légèrement écartés en éventail, la paume et le pouce ;
  // dessinés deux fois (contour épais dessous, peau dessus) pour n'avoir que le contour extérieur
  return (
    <g {...props}>
      <rect x="19.5" y="9" width="8.4" height="30" rx="4.2" transform="rotate(-14 23.7 39)" />
      <rect x="28.6" y="4" width="8.4" height="35" rx="4.2" transform="rotate(-4 32.8 39)" />
      <rect x="37.6" y="5.5" width="8.4" height="34" rx="4.2" transform="rotate(6 41.8 39)" />
      <rect x="46" y="12" width="7.8" height="28" rx="3.9" transform="rotate(16 49.9 40)" />
      <path d="M20 36h33v6c0 9-6.5 15-16 15h-2c-8.6 0-15-6.2-15-14z" />
      <rect x="9" y="30" width="8.8" height="22" rx="4.4" transform="rotate(-46 13.4 41)" />
    </g>
  )
}
export function MainSalut({ taille = 32 }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 64 64" aria-hidden="true" className="main-salut inline-block shrink-0 align-[-5px]">
      {/* les traits du mouvement */}
      <g fill="none" stroke="#7aa2f7" strokeWidth="3.2" strokeLinecap="round">
        <path d="M7.5 22c-2 3.2-2.3 7-.8 10.4" /><path d="M13.5 18c-2.8 4-3 9-1 13" />
        <path d="M50 5.5c3.4 1.3 6 4 7.2 7.6" /><path d="M48 11.5c2.2.9 3.8 2.6 4.6 4.8" />
      </g>
      <g transform="rotate(-10 36 40)">
        <FormeMain fill={CONTOUR} stroke={CONTOUR} strokeWidth="4" strokeLinejoin="round" />
        <FormeMain fill={PEAU} />
        {/* la lumière sur la paume et le bout des doigts */}
        <path d="M27 49c3.5 3 8.5 4 13 3.4" fill="none" stroke="#b07444" strokeWidth="2.2" strokeLinecap="round" opacity=".8" />
        <ellipse cx="22" cy="15" rx="1.5" ry="2.8" fill="#b07444" opacity=".75" transform="rotate(-14 22 15)" />
        <ellipse cx="32" cy="10" rx="1.5" ry="2.8" fill="#b07444" opacity=".75" />
        <ellipse cx="42.5" cy="11.5" rx="1.5" ry="2.8" fill="#b07444" opacity=".75" transform="rotate(6 42.5 11.5)" />
      </g>
    </svg>
  )
}
