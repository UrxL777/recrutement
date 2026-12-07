// Le sablier de la recherche : il prend la place des anciens résultats tant que la recherche dure.
// Démarche :
//   - un sablier dessiné (SVG, pas d'emoji) : bleu marine, sable doré qui coule du haut vers le bas,
//     puis il se retourne et recommence (animations SVG, sans bibliothèque)
//   - sous le sablier, une phrase qui avance toutes les quelques secondes pour dire où en est la recherche,
//     avec des petits points qui se remplissent (c'est une indication : le serveur ne renvoie pas ses étapes)
import { useEffect, useState } from 'react'

const ETAPES = ['Je lis votre demande', 'Je vérifie le métier de chaque candidat', 'Je lis les CV qui correspondent', 'Je classe les candidats']
const DUREE_ETAPE_MS = 2500
const CYCLE = '3.4s'   // le temps que le sable met à couler, retournement compris

export default function Sablier({ titre = 'Recherche en cours…', etapes = ETAPES }) {
  const [etape, setEtape] = useState(0)
  useEffect(() => {
    const minuteur = setInterval(() => setEtape((e) => Math.min(e + 1, etapes.length - 1)), DUREE_ETAPE_MS)
    return () => clearInterval(minuteur)
  }, [etapes.length])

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
      <p className="mt-1 text-slate-600">{etapes[etape]}</p>
      <div className="mt-3.5 flex gap-1.5" aria-hidden="true">
        {etapes.map((e, i) => <span key={e} className={`h-2 w-2 rounded-full transition-colors ${i <= etape ? 'bg-principal' : 'bg-ciel'}`} />)}
      </div>
    </section>
  )
}
