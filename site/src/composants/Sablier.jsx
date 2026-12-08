// Le sablier de la recherche : il prend la place des anciens résultats tant que la recherche dure.
// Démarche :
//   - un vrai sablier dessiné en SVG (pas d'emoji), seulement le verre (sans plateaux ni montants) :
//     une ampoule de verre transparente avec ses reflets, du sable en grains (deux trames de petits points, sans filtre : léger pour les téléphones) qui se creuse
//     en entonnoir en haut, tombe en filet de grains et forme un tas en cône en bas ; dès que le sable a fini de couler, il se retourne vite
//   - sous le sablier, le compte rendu en direct : les étapes envoyées par le serveur au moment où il les commence
//     (pas de phrases minutées). Une seule ligne : chaque nouvelle étape remplace la précédente (elle glisse
//     et apparaît en fondu), avec des points qui s'animent ; la page ne se remplit pas de phrases
//   - le sablier est posé dans un rond bleu marine (avec un halo bleu clair) : sur le fond blanc, le verre clair
//     se perdait ; sur le bleu marine, le verre et le sable doré ressortent
//   - useId : chaque sablier a ses propres identifiants de dégradés et de découpes
import { useId } from 'react'

const CYCLE = '20s'  // le sable coule lentement (environ 19 s) ; dès qu'il a fini, le sablier se retourne vite (0,7 s)

export default function Sablier({ titre = 'Recherche en cours…', etapes = [] }) {
  const id = useId().replace(/:/g, '')
  const liste = etapes.length ? etapes : ['Je contacte le serveur']   // seule la dernière est affichée
  return (
    <section aria-live="polite" className="mt-8 flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-4 pt-9 pb-8 text-center">
  <div className="grid h-[164px] w-[164px] place-items-center rounded-full bg-marine shadow-[0_0_0_10px_var(--color-ciel),0_18px_40px_rgba(11,31,68,.25)]">
  <svg width="76" height="124" viewBox="18 12 84 136" aria-hidden="true">
    <defs>
      <linearGradient id={`${id}-verre`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#cfe0f7" stopOpacity=".75" /><stop offset=".3" stopColor="#ffffff" stopOpacity=".2" />
        <stop offset=".7" stopColor="#ffffff" stopOpacity=".12" /><stop offset="1" stopColor="#b8cdeb" stopOpacity=".7" />
      </linearGradient>
      <linearGradient id={`${id}-sable`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f4d58e" /><stop offset=".5" stopColor="#dcab4c" /><stop offset="1" stopColor="#b98630" />
      </linearGradient>
      <pattern id={`${id}-grainsA`} width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1" cy="1.2" r=".5" fill="#8a5f1c" opacity=".55" /><circle cx="3.6" cy="2.6" r=".45" fill="#fff6d8" opacity=".8" /><circle cx="2.1" cy="4.1" r=".4" fill="#9c6f22" opacity=".45" /></pattern>
      <pattern id={`${id}-grainsB`} width="7" height="6" patternUnits="userSpaceOnUse"><circle cx="5.2" cy=".9" r=".4" fill="#fff" opacity=".55" /><circle cx="1.6" cy="3.3" r=".45" fill="#7a521a" opacity=".5" /><circle cx="4.4" cy="5" r=".35" fill="#c99236" opacity=".7" /></pattern>
      <clipPath id={`${id}-interieur`}><path d="M33 23 C21 56 54 70 57 80 C54 90 21 104 33 137 Q60 145 87 137 C99 104 66 90 63 80 C66 70 99 56 87 23 Q60 15 33 23 Z" /></clipPath>
      <clipPath id={`${id}-haut`}><rect x="0" y="0" width="120" height="80.5" /></clipPath>
      <clipPath id={`${id}-bas`}><rect x="0" y="79.5" width="120" height="80" /></clipPath>
    </defs>
    <g>
      {/* le fond du verre */}
      <path d="M33 23 C21 56 54 70 57 80 C54 90 21 104 33 137 Q60 145 87 137 C99 104 66 90 63 80 C66 70 99 56 87 23 Q60 15 33 23 Z" fill={`url(#${id}-verre)`} />
      <g clipPath={`url(#${id}-interieur)`}>
        {/* le sable du haut : sa surface creuse un entonnoir et descend */}
        <g clipPath={`url(#${id}-haut)`}>
          <g>
            <path d="M10 44 Q60 52 110 44 V96 H10 Z" fill={`url(#${id}-sable)`} />
            <path d="M10 44 Q60 52 110 44 V96 H10 Z" fill={`url(#${id}-grainsA)`} />
            <path d="M10 44 Q60 52 110 44 V96 H10 Z" fill={`url(#${id}-grainsB)`} />
            <animateTransform attributeName="transform" type="translate" values="0 0;0 38;0 38" keyTimes="0;.955;1" dur={CYCLE} repeatCount="indefinite" />
          </g>
        </g>
        {/* le filet de grains qui tombe */}
        <g fill="#d9a646">
          <rect x="59.2" y="79" width="1.6" height="58" opacity=".55">
            <animate attributeName="opacity" values=".55;.55;0;0" keyTimes="0;.95;.955;1" dur={CYCLE} repeatCount="indefinite" />
          </rect>
          <g>
            <animate attributeName="opacity" values="1;1;0;0" keyTimes="0;.95;.955;1" dur={CYCLE} repeatCount="indefinite" />
            <circle cx="60" r="1"><animate attributeName="cy" values="80;136" dur="1.1s" repeatCount="indefinite" /></circle>
            <circle cx="59.4" r=".8"><animate attributeName="cy" values="80;136" dur="1.1s" begin=".28s" repeatCount="indefinite" /></circle>
            <circle cx="60.6" r=".9"><animate attributeName="cy" values="80;136" dur="1.1s" begin=".55s" repeatCount="indefinite" /></circle>
            <circle cx="60.1" r=".7"><animate attributeName="cy" values="80;136" dur="1.1s" begin=".82s" repeatCount="indefinite" /></circle>
          </g>
        </g>
        {/* le tas du bas, en cône, qui monte */}
        <g clipPath={`url(#${id}-bas)`}>
          <g>
            <path d="M8 160 V120 Q40 116 60 101 Q80 116 112 120 V160 Z" fill={`url(#${id}-sable)`} />
            <path d="M8 160 V120 Q40 116 60 101 Q80 116 112 120 V160 Z" fill={`url(#${id}-grainsA)`} />
            <path d="M8 160 V120 Q40 116 60 101 Q80 116 112 120 V160 Z" fill={`url(#${id}-grainsB)`} />
            <animateTransform attributeName="transform" type="translate" values="0 40;0 0;0 0" keyTimes="0;.955;1" dur={CYCLE} repeatCount="indefinite" />
          </g>
        </g>
      </g>
      {/* les reflets du verre */}
      <path d="M33 23 C21 56 54 70 57 80 C54 90 21 104 33 137 Q60 145 87 137 C99 104 66 90 63 80 C66 70 99 56 87 23 Q60 15 33 23 Z"
        fill="none" stroke="#c9d8f2" strokeWidth="1.6" />
      <path d="M36 30 C30 48 40 60 50 69" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".85" />
      <path d="M35 128 C31 116 36 104 46 96" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".7" />
      <path d="M84 34 C88 46 84 56 76 64" fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" opacity=".5" />
      {/* à la fin, il se retourne */}
      <animateTransform attributeName="transform" type="rotate" values="0 60 80;0 60 80;180 60 80" keyTimes="0;.965;1" calcMode="spline" keySplines="0 0 1 1;.5 0 .3 1" dur={CYCLE} repeatCount="indefinite" />
    </g>
  </svg>
  </div>
      <h2 className="mt-7 text-lg font-bold text-marine">{titre}</h2>
      <p className="mt-3 flex min-h-[3rem] w-full max-w-md items-start justify-center text-center text-sm font-medium text-marine"
        role="status" aria-live="polite">
        {/* la clé change à chaque étape : React remplace la ligne, et l'animation d'entrée rejoue */}
        <span key={liste.length} className="etape-entre inline-block">
          {liste[liste.length - 1]}<span className="points-attente" aria-hidden="true" />
        </span>
      </p>
    </section>
  )
}
