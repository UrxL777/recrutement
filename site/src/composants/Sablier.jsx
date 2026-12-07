// Le sablier de la recherche : il prend la place des anciens résultats tant que la recherche dure.
// Démarche :
//   - un vrai sablier dessiné en SVG (pas d'emoji) : deux plateaux bleu marine filetés d'or, quatre montants,
//     une ampoule de verre transparente avec ses reflets, du sable en grains (deux trames de petits points, sans filtre : léger pour les téléphones) qui se creuse
//     en entonnoir en haut, tombe en filet de grains et forme un tas en cône en bas ; à la fin il se retourne
//   - sous le sablier, le compte rendu en direct : les étapes envoyées par le serveur au moment où il les commence
//     (pas de phrases minutées) ; les étapes finies sont cochées, celle en cours a des points qui s'animent
//   - useId : chaque sablier a ses propres identifiants de dégradés et de découpes
import { useId } from 'react'
import { IconeValider } from './Icones'

const CYCLE = '6s'   // le temps que le sable met à couler, retournement compris

export default function Sablier({ titre = 'Recherche en cours…', etapes = [] }) {
  const id = useId().replace(/:/g, '')
  const liste = etapes.length ? etapes : ['Je contacte le serveur']
  return (
    <section aria-live="polite" className="mt-8 flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-4 pt-9 pb-8 text-center">
  <svg width="120" height="160" viewBox="0 0 120 160" aria-hidden="true">
    <defs>
      <linearGradient id={`${id}-bois`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#2a4a85" /><stop offset=".45" stopColor="#0b1f44" /><stop offset="1" stopColor="#06122a" />
      </linearGradient>
      <linearGradient id={`${id}-or`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f6d58a" /><stop offset=".5" stopColor="#d4a23f" /><stop offset="1" stopColor="#9c7425" />
      </linearGradient>
      <linearGradient id={`${id}-montant`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#06122a" /><stop offset=".35" stopColor="#3a5c9a" /><stop offset="1" stopColor="#0b1f44" />
      </linearGradient>
      <linearGradient id={`${id}-verre`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#cfe0f7" stopOpacity=".75" /><stop offset=".3" stopColor="#ffffff" stopOpacity=".2" />
        <stop offset=".7" stopColor="#ffffff" stopOpacity=".12" /><stop offset="1" stopColor="#b8cdeb" stopOpacity=".7" />
      </linearGradient>
      <linearGradient id={`${id}-sable`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f4d58e" /><stop offset=".5" stopColor="#dcab4c" /><stop offset="1" stopColor="#b98630" />
      </linearGradient>
      <pattern id={`${id}-grainsA`} width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1" cy="1.2" r=".5" fill="#8a5f1c" opacity=".55" /><circle cx="3.6" cy="2.6" r=".45" fill="#fff6d8" opacity=".8" /><circle cx="2.1" cy="4.1" r=".4" fill="#9c6f22" opacity=".45" /></pattern>
      <pattern id={`${id}-grainsB`} width="7" height="6" patternUnits="userSpaceOnUse"><circle cx="5.2" cy=".9" r=".4" fill="#fff" opacity=".55" /><circle cx="1.6" cy="3.3" r=".45" fill="#7a521a" opacity=".5" /><circle cx="4.4" cy="5" r=".35" fill="#c99236" opacity=".7" /></pattern>
      <clipPath id={`${id}-interieur`}><path d="M33 23 C21 56 54 70 57 80 C54 90 21 104 33 137 H87 C99 104 66 90 63 80 C66 70 99 56 87 23 Z" /></clipPath>
      <clipPath id={`${id}-haut`}><rect x="0" y="0" width="120" height="80.5" /></clipPath>
      <clipPath id={`${id}-bas`}><rect x="0" y="79.5" width="120" height="80" /></clipPath>
      <radialGradient id={`${id}-ombre`}><stop offset="0" stopColor="#0b1f44" stopOpacity=".28" /><stop offset="1" stopColor="#0b1f44" stopOpacity="0" /></radialGradient>
    </defs>
    <ellipse cx="60" cy="154" rx="50" ry="5" fill={`url(#${id}-ombre)`} />
    <g>
      {/* le fond du verre */}
      <path d="M33 23 C21 56 54 70 57 80 C54 90 21 104 33 137 H87 C99 104 66 90 63 80 C66 70 99 56 87 23 Z" fill={`url(#${id}-verre)`} />
      <g clipPath={`url(#${id}-interieur)`}>
        {/* le sable du haut : sa surface creuse un entonnoir et descend */}
        <g clipPath={`url(#${id}-haut)`}>
          <g>
            <path d="M10 44 Q60 52 110 44 V96 H10 Z" fill={`url(#${id}-sable)`} />
            <path d="M10 44 Q60 52 110 44 V96 H10 Z" fill={`url(#${id}-grainsA)`} />
            <path d="M10 44 Q60 52 110 44 V96 H10 Z" fill={`url(#${id}-grainsB)`} />
            <animateTransform attributeName="transform" type="translate" values="0 0;0 38;0 38" keyTimes="0;.86;1" dur={CYCLE} repeatCount="indefinite" />
          </g>
        </g>
        {/* le filet de grains qui tombe */}
        <g fill="#d9a646">
          <rect x="59.2" y="79" width="1.6" height="58" opacity=".55">
            <animate attributeName="opacity" values=".55;.55;0;0" keyTimes="0;.85;.86;1" dur={CYCLE} repeatCount="indefinite" />
          </rect>
          <g>
            <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.85;.86;1" dur={CYCLE} repeatCount="indefinite" />
            <circle cx="60" r="1"><animate attributeName="cy" values="80;136" dur=".55s" repeatCount="indefinite" /></circle>
            <circle cx="59.4" r=".8"><animate attributeName="cy" values="80;136" dur=".55s" begin=".14s" repeatCount="indefinite" /></circle>
            <circle cx="60.6" r=".9"><animate attributeName="cy" values="80;136" dur=".55s" begin=".28s" repeatCount="indefinite" /></circle>
            <circle cx="60.1" r=".7"><animate attributeName="cy" values="80;136" dur=".55s" begin=".41s" repeatCount="indefinite" /></circle>
          </g>
        </g>
        {/* le tas du bas, en cône, qui monte */}
        <g clipPath={`url(#${id}-bas)`}>
          <g>
            <path d="M8 160 V120 Q40 116 60 101 Q80 116 112 120 V160 Z" fill={`url(#${id}-sable)`} />
            <path d="M8 160 V120 Q40 116 60 101 Q80 116 112 120 V160 Z" fill={`url(#${id}-grainsA)`} />
            <path d="M8 160 V120 Q40 116 60 101 Q80 116 112 120 V160 Z" fill={`url(#${id}-grainsB)`} />
            <animateTransform attributeName="transform" type="translate" values="0 40;0 0;0 0" keyTimes="0;.86;1" dur={CYCLE} repeatCount="indefinite" />
          </g>
        </g>
      </g>
      {/* les reflets du verre */}
      <path d="M33 23 C21 56 54 70 57 80 C54 90 21 104 33 137 H87 C99 104 66 90 63 80 C66 70 99 56 87 23 Z"
        fill="none" stroke="#9db4d8" strokeWidth="1.3" />
      <path d="M36 30 C30 48 40 60 50 69" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".85" />
      <path d="M35 128 C31 116 36 104 46 96" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".7" />
      <path d="M84 34 C88 46 84 56 76 64" fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" opacity=".5" />
      {/* les montants et les plateaux */}
      <rect x="15" y="22" width="6" height="116" rx="3" fill={`url(#${id}-montant)`} />
      <rect x="99" y="22" width="6" height="116" rx="3" fill={`url(#${id}-montant)`} />
      <rect x="13" y="48" width="10" height="3" rx="1.5" fill={`url(#${id}-or)`} /><rect x="97" y="48" width="10" height="3" rx="1.5" fill={`url(#${id}-or)`} />
      <rect x="13" y="109" width="10" height="3" rx="1.5" fill={`url(#${id}-or)`} /><rect x="97" y="109" width="10" height="3" rx="1.5" fill={`url(#${id}-or)`} />
      <rect x="9" y="8" width="102" height="12" rx="5" fill={`url(#${id}-bois)`} />
      <rect x="12" y="19" width="96" height="3.5" rx="1.75" fill={`url(#${id}-or)`} />
      <rect x="12" y="137.5" width="96" height="3.5" rx="1.75" fill={`url(#${id}-or)`} />
      <rect x="9" y="140" width="102" height="12" rx="5" fill={`url(#${id}-bois)`} />
      <rect x="14" y="10" width="92" height="2" rx="1" fill="#fff" opacity=".18" />
      <rect x="14" y="142" width="92" height="2" rx="1" fill="#fff" opacity=".18" />
      {/* à la fin, il se retourne */}
      <animateTransform attributeName="transform" type="rotate" values="0 60 80;0 60 80;180 60 80" keyTimes="0;.9;1" dur={CYCLE} repeatCount="indefinite" />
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
