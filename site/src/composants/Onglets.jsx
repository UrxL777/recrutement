// Le menu d'un espace : des onglets en haut sur ordinateur, une barre en bas sur téléphone (comme une application)
// onglets : [{ id, texte, icone, nb }] ; nb affiche une pastille (offres non lues, nouveaux messages…)
export const ICONES = {
  cv: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>,
  offres: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16v12H5.2L4 17.2z" /><path d="M8 9h8M8 12h5" /></svg>,
  candidatures: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>,
  rechercher: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>,
  recrutements: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
  vivier: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17.5" cy="9" r="2.6" /><path d="M16 14.2c3.2-.4 5.5 1.8 5.5 5" /></svg>,
}

const Pastille = ({ nb }) => nb > 0 && <span className="min-w-[17px] rounded-full bg-principal px-1.5 text-center text-[10.5px] leading-[17px] text-white">{nb}</span>

export default function Onglets({ onglets, actif, onChanger }) {
  return (
    <>
      <nav aria-label="Menu" className="mb-6 hidden gap-1 sm:flex">
        {onglets.map((o) => (
          <button key={o.id} type="button" onClick={() => onChanger(o.id)} aria-current={o.id === actif ? 'page' : undefined}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 font-semibold ${o.id === actif ? 'bg-ciel text-marine' : 'text-slate-600 hover:bg-white'}`}>
            {o.icone}{o.texte}<Pastille nb={o.nb} />
          </button>
        ))}
      </nav>
      <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-slate-200 bg-white px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] sm:hidden">
        {onglets.map((o) => (
          <button key={o.id} type="button" onClick={() => onChanger(o.id)} aria-current={o.id === actif ? 'page' : undefined}
            className={`relative flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${o.id === actif ? 'text-principal' : 'text-slate-500'}`}>
            {o.icone}{o.texte}
            {o.nb > 0 && <span className="absolute top-0 left-[55%]"><Pastille nb={o.nb} /></span>}
          </button>
        ))}
      </nav>
    </>
  )
}
