// Le sablier de la recherche : il prend la place des anciens résultats tant que la recherche dure.
// Démarche :
//   - un sablier dessiné (SVG, pas d'emoji) : bleu marine, sable doré qui coule du haut vers le bas,
//     puis il se retourne et recommence (animations SVG, sans bibliothèque)
//   - sous le sablier, le compte rendu en direct : les étapes envoyées par le serveur au moment où il les commence
//     (pas de phrases minutées) ; les étapes finies sont cochées, celle en cours a des points qui s'animent
import { IconeValider } from './Icones'

const CYCLE = '3.4s'   // le temps que le sable met à couler, retournement compris

export default function Sablier({ titre = 'Recherche en cours…', etapes = [] }) {
  const liste = etapes.length ? etapes : ['Je contacte le serveur']

  return (
    <section aria-live="polite" className="mt-8 flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-4 pt-9 pb-8 text-center">
      <svg width="92" height="116" viewBox="0 0 80 100" aria-hidden="true">
        <defs>
          <clipPath id="sablier-haut"><path d="M21 12 H59 C59 31 45 40 40 50 C35 40 21 31 21 12 Z" /></clipPath>
          <clipPath id="sablier-bas"><path d="M21 88 H59 C59 69 45 60 40 50 C35 60 21 69 21 88 Z" /></clipPath>
        </defs>
        <g>
          {/* le verre */}
          <path d="M21 12 H59 C59 31 45 40 40 50 C45 60 59 69 59 88 H21 C21 69 35 60 40 50 C35 40 21 31 21 12 Z"
            fill="#f4f7fe" stroke="#0b1f44" strokeWidth="2.4" strokeLinejoin="round" />
          {/* le sable du haut, qui descend */}
          <g clipPath="url(#sablier-haut)">
            <rect x="15" y="22" width="50" height="40" fill="#f2b544">
              <animate attributeName="y" values="22;50;50" keyTimes="0;0.85;1" dur={CYCLE} repeatCount="indefinite" />
            </rect>
          </g>
          {/* le filet de sable qui coule */}
          <line x1="40" y1="48" x2="40" y2="86" stroke="#f2b544" strokeWidth="1.8" strokeDasharray="2.5 2.5">
            <animate attributeName="stroke-dashoffset" values="0;-10" dur="0.35s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;0.84;0.86;1" dur={CYCLE} repeatCount="indefinite" />
          </line>
          {/* le sable du bas, qui monte */}
          <g clipPath="url(#sablier-bas)">
            <rect x="15" y="88" width="50" height="40" fill="#e0a12e">
              <animate attributeName="y" values="88;62;62" keyTimes="0;0.85;1" dur={CYCLE} repeatCount="indefinite" />
            </rect>
          </g>
          {/* les montants */}
          <rect x="14" y="6" width="52" height="6" rx="3" fill="#0b1f44" />
          <rect x="14" y="88" width="52" height="6" rx="3" fill="#0b1f44" />
          {/* à la fin, le sablier se retourne */}
          <animateTransform attributeName="transform" type="rotate" values="0 40 50;0 40 50;180 40 50"
            keyTimes="0;0.88;1" dur={CYCLE} repeatCount="indefinite" />
        </g>
      </svg>
      <h2 className="mt-4 text-lg font-bold text-marine">{titre}</h2>
      <ol className="mt-4 w-full max-w-md space-y-2 text-left text-sm">
        {liste.map((texte, i) => {
          const enCours = i === liste.length - 1
          return (
            <li key={i} className={`flex items-start gap-2.5 ${enCours ? 'font-medium text-marine' : 'text-slate-500'}`}>
              <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${enCours ? 'bg-ciel' : 'bg-principal text-white'}`}>
                {enCours ? <span className="h-1.5 w-1.5 animate-ping rounded-full bg-principal" /> : <IconeValider taille={10} />}
              </span>
              <span>{texte}{enCours && <span className="points-attente" aria-hidden="true" />}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
