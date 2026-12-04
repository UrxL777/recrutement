import { IconeCerveau } from './Icones'

// Le logo de RecrutSmart : deux personnes qui se rejoignent (le candidat et le recruteur) et l'étincelle « smart »
// slogan : la phrase « Plateforme de recrutement intelligente » sous le nom
export default function Logo({ taille = 32, clair = false, texte = true, slogan = false }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-titre text-xl font-extrabold tracking-tight">
      <svg width={taille} height={taille} viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="11" fill={clair ? "#1d3a78" : "#0b1f44"} />
        <circle cx="14" cy="14" r="4.2" fill="#8fb0ff" />
        <circle cx="26" cy="14" r="4.2" fill="#ffffff" />
        <path d="M7 30c0-5 3.2-8.4 7-8.4 2.4 0 4.4 1.2 6 3.1 1.6-1.9 3.6-3.1 6-3.1 3.8 0 7 3.4 7 8.4" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M7 30c0-5 3.2-8.4 7-8.4 2.4 0 4.4 1.2 6 3.1" fill="none" stroke="#8fb0ff" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M33 4.5l1.1 2.6 2.6 1.1-2.6 1.1L33 12l-1.1-2.7-2.6-1.1 2.6-1.1z" fill="#f2b544" />
      </svg>
      {texte && (
        <span className="leading-tight">
          <span className={clair ? 'text-white' : 'text-marine'}>Recrut</span>
          <span className={clair ? 'text-[#8fb0ff]' : 'text-principal'}>Smart</span>
          {slogan && (
            <span className={`flex items-center gap-1.5 font-sans text-[11px] font-semibold uppercase tracking-[0.12em] ${clair ? 'text-[#c9d6f6]' : 'text-slate-500'}`}>
              <IconeCerveau taille={13} />Plateforme de recrutement intelligente
            </span>
          )}
        </span>
      )}
    </span>
  )
}
