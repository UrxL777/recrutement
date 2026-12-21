// La page d'accueil d'un espace connecté, sur ordinateur seulement (sur téléphone, l'application reste directe).
// Démarche, comme la maquette validée :
//   1. « Comment ça marche » : une carte blanche posée sur la vague du haut de page, les 4 étapes
//   2. « Tout ce dont vous avez besoin » : un raccourci par écran de l'espace, avec un chiffre (offres, contacts…)
//   3. deux sections photo + texte, en alternance ; les photos sont affichées en entier (rien n'est coupé)
//   4. un bandeau bleu marine qui invite à passer à l'action
const TEXTES = {
  recruteur: {
    etapes: [
      ['Décrivez la personne', '« Une cheffe de cuisine qui encadre une équipe, à Abidjan. »'],
      ['L\'IA lit chaque CV', 'Elle juge au sens, pas aux mots-clés, et calcule l\'âge, l\'expérience et le lieu.'],
      ['Comparez les preuves', 'Chaque critère est justifié par une phrase du CV.'],
      ['Contactez et discutez', 'Envoyez une offre, puis échangez dans la conversation.'],
    ],
    raccourcis: [
      ['rechercher', 'Rechercher', 'Trouvez un profil en décrivant la personne avec vos mots.'],
      ['recrutements', 'Mes recrutements', 'Suivez les réponses des candidats et vos conversations.'],
      ['vivier', 'Mon vivier', 'Retrouvez les candidats contactés et leur CV.'],
    ],
    histoires: [
      ['/images/2-entretien.jpg', 'Un recruteur échange avec un candidat pendant un entretien', 'LE CV LU EN ENTIER', 'L\'IA lit chaque CV comme vous le feriez',
        'Elle ne cherche pas seulement des mots-clés : elle comprend le sens. « Agronome spécialisé dans le cacao » répond à « spécialiste du cacao ».',
        ['Les CV dans toutes les langues, traduits pour vous', 'L\'âge, l\'expérience et le lieu calculés, jamais devinés', 'Aucun préjugé : la religion et l\'origine ne comptent jamais']],
      ['/images/4-reunion-presentation.jpg', 'Une réunion : un homme présente un écran devant une équipe assise autour de la table', 'DES PREUVES, PAS DES PROMESSES', 'Vous savez pourquoi chaque profil correspond',
        'Pour chaque critère, une phrase vous montre ce que dit le CV, avec les mots importants surlignés.',
        ['Un score clair : 100 % quand tout est écrit', '« Le CV le laisse supposer » quand c\'est moins sûr', 'Les autres compétences du candidat, en bonus']],
    ],
    appel: ['Prêt à trouver votre prochain talent ?', 'Écrivez votre besoin en une phrase : l\'IA s\'occupe de lire les CV.'],
  },
  candidat: {
    etapes: [
      ['Déposez votre CV', 'PDF, Word ou photo, dans n\'importe quelle langue.'],
      ['Vérifiez votre résumé', 'L\'IA le prépare ; vous le corrigez ou le complétez.'],
      ['Recevez des offres', 'Les recruteurs vous trouvent et vous écrivent.'],
      ['Discutez et décrochez', 'Acceptez une offre et échangez avec le recruteur.'],
    ],
    raccourcis: [
      ['cv', 'Mon CV', 'Déposez, vérifiez et publiez votre CV.'],
      ['offres', 'Offres reçues', 'Les recruteurs intéressés par votre profil.'],
      ['candidatures', 'Mes candidatures', 'Vos échanges avec les recruteurs.'],
    ],
    histoires: [
      ['/images/2-entretien.jpg', 'Un recruteur échange avec un candidat pendant un entretien', 'UN SEUL DÉPÔT', 'Votre CV travaille pour vous',
        'Une fois publié, votre CV est lu par l\'IA à chaque recherche d\'un recruteur. Si votre profil correspond, vous recevez son offre.',
        ['Gratuit pour les candidats', 'Votre CV dans la langue de votre choix', 'Vous décidez : accepter ou refuser chaque offre']],
      ['/images/5-reunion-equipe.jpg', 'Une réunion : un homme présente devant un écran, l\'équipe est assise autour de la table', 'VOUS GARDEZ LA MAIN', 'Un résumé que vous pouvez corriger',
        'L\'IA peut se tromper. Avant de publier, vous relisez votre résumé et vous corrigez ce qui ne va pas.',
        ['Le détail de votre CV, champ par champ', 'Vos corrections gardées, même si vous quittez la page', 'Matchy répond à vos questions à tout moment']],
    ],
    appel: ['Prêt à être trouvé par les recruteurs ?', 'Déposez votre CV : il ne faut que quelques minutes.'],
  },
}

const Coche = ({ taille = 22, epaisseur = 2.4 }) => (
  <svg aria-hidden="true" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={epaisseur} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
)
const SurTitre = ({ children, centre }) => (
  <p className={`flex items-center gap-3 text-xs font-bold tracking-[0.14em] text-[#a8790f] ${centre ? 'justify-center' : ''}`}>
    <span className="h-px w-7 bg-[#c9a24a]" />{children}{centre && <span className="h-px w-7 bg-[#c9a24a]" />}
  </p>
)

// role : 'candidat' | 'recruteur' ; chiffres : { id: 'texte' } sous chaque raccourci ; bouton, onBouton : l'action principale
export default function AccueilEspace({ role, onAller, chiffres = {}, bouton, onBouton }) {
  const t = TEXTES[role]
  return (
    <div className="grid gap-16 sm:gap-18">
      <section className="relative -mt-[70px] grid gap-6 rounded-3xl border border-slate-200 bg-white px-7 py-8 shadow-[0_18px_40px_rgba(11,31,68,.08)]">
        <div className="flex items-center gap-4"><span className="h-px flex-1 bg-slate-200" /><h2 className="text-2xl font-extrabold">Comment ça marche</h2><span className="h-px flex-1 bg-slate-200" /></div>
        <div className="grid gap-4.5 md:grid-cols-2 lg:grid-cols-4">
          {t.etapes.map(([titre, texte], i) => (
            <div key={titre} className="grid content-start gap-2.5 rounded-2xl bg-fond p-5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-marine font-titre text-lg font-extrabold text-or">{i + 1}</span>
              <b>{titre}</b>
              <span className="text-sm leading-relaxed text-slate-600">{texte}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-5">
        <SurTitre centre>VOTRE ESPACE</SurTitre>
        <h2 className="text-center text-3xl font-extrabold">Tout ce dont vous avez besoin</h2>
        <div className="mt-1 grid gap-4.5 md:grid-cols-3">
          {t.raccourcis.map(([id, titre, texte]) => (
            <button key={id} type="button" onClick={() => onAller(id)}
              className="grid content-start gap-3 rounded-3xl border border-slate-200 bg-white p-6 text-left shadow-[0_18px_40px_rgba(11,31,68,.06)] transition hover:-translate-y-0.5 hover:border-blue-200">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-or text-marine"><Coche /></span>
              <b className="font-titre text-xl">{titre}</b>
              <span className="text-sm leading-relaxed text-slate-600">{texte}</span>
              {chiffres[id] && <span className="text-sm font-semibold text-principal">{chiffres[id]}</span>}
            </button>
          ))}
        </div>
      </section>

      {t.histoires.map(([photo, alt, surTitre, titre, texte, points], i) => (
        <section key={titre} className={`flex flex-col items-center gap-10 md:flex-row ${i % 2 ? 'md:flex-row-reverse' : ''}`}>
          <div className="w-full flex-1 overflow-hidden rounded-3xl bg-marine-clair shadow-[0_24px_50px_rgba(11,31,68,.18)]">
            <img src={photo} alt={alt} className="block h-auto w-full" />   {/* en entier : rien n'est coupé */}
          </div>
          <div className="grid flex-1 content-start gap-3.5">
            <SurTitre>{surTitre}</SurTitre>
            <h2 className="text-3xl leading-tight font-extrabold">{titre}</h2>
            <p className="leading-relaxed text-slate-600">{texte}</p>
            <ul className="mt-1 grid gap-2.5">
              {points.map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-[15px]">
                  <span className="grid h-5.5 w-5.5 shrink-0 place-items-center rounded-md bg-[#fdf3de] text-[#a8790f]"><Coche taille={14} epaisseur={3} /></span>{p}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      <section className="flex flex-wrap items-center gap-6 rounded-3xl bg-marine px-8 py-10 text-white">
        <div className="min-w-[280px] flex-1">
          <h2 className="text-[28px] font-extrabold">{t.appel[0]}</h2>
          <p className="mt-2 leading-relaxed text-[#c4d2f0]">{t.appel[1]}</p>
        </div>
        <button type="button" onClick={onBouton} className="h-13 rounded-xl bg-or px-6 font-bold text-marine hover:brightness-105">{bouton}</button>
      </section>
    </div>
  )
}
