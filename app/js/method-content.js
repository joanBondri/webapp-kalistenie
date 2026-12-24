// The text of the « La méthode » screen: what the app does, why, and what research says about it.
// Display text only. Every study quoted here was checked against its registry record and its
// abstract; the numbers in the text come from those abstracts.

// How solid the ground is under each choice.
export const LEVELS = Object.freeze({
  established: { label: 'Établi', meaning: 'Plusieurs études vont dans le même sens.' },
  partial: { label: 'En partie établi', meaning: 'Le principe est étudié, pas ce cas précis.' },
  practice: { label: 'Choix pratique', meaning: 'Aucune étude : une règle de bon sens, à ajuster.' },
});

export const METHOD_INTRO = Object.freeze([
  'La méthode tient en trois idées : faire la plupart de tes séries en dessous de ton max, finir par une vraie série max qui mesure où tu en es, et laisser ce résultat décider de la suite.',
  'Elle est construite pour une chose avant tout : que tu continues, même les semaines sans envie. Peu de séries, presque rien à saisir, des cibles que tu tiens.',
  'La règle vient de ta fiche technique, pas d’une étude. Les études ont été cherchées après coup, pour voir ce qui tient et ce qui ne tient pas. Aucune n’a testé ce programme tel quel : chaque partie porte donc une étiquette.',
]);

const percent = (fraction) => `${Math.round(fraction * 100)} %`;
const tours = (count) => `${count} ${count > 1 ? 'tours' : 'tour'}`;

// `does` is what the app does, `text` why and how far research backs it, `setting` the user's
// current value when the choice can be changed in the settings.
export const METHOD_SECTIONS = Object.freeze([
  {
    id: 'rotation',
    title: 'Trois séances en rotation',
    level: 'practice',
    does: 'Les séances A, B et C se suivent, sans jour fixe : sauter un jour ne fait sauter aucune zone. Le tirage revient deux fois par séance, la poussée une fois.',
    text: [
      'À volume égal, répartir les séries sur plus ou moins de séances change peu les résultats. Alterner sert surtout à travailler plus de mouvements sans allonger la séance.',
      'Le partage exact entre les zones est un choix, pas un résultat d’étude. Il part de ton retard en tirage.',
      'Quand ton max montre qu’un mouvement devient facile, l’appli propose une variante plus dure. Les seuils sont des repères pratiques. Un nouveau mouvement commence par une série max, qui fixe sa cible.',
      'Le rowing commence avec une série de moins pendant ses six premières séances, par prudence pour les coudes.',
    ],
    sources: ['schoenfeld2019', 'pelland2026'],
  },
  {
    id: 'target',
    title: 'Des séries à 60 % de ton max',
    level: 'partial',
    does: 'Après un test, ta cible vaut 60 % de ton max, arrondi en dessous : 10 tractions donnent des séries de 6.',
    text: [
      'Pour la force, s’arrêter avant l’échec marche aussi bien qu’aller au bout : une synthèse de 15 études ne trouve pas de différence, et les gains restent les mêmes sur une large plage de reps gardées en réserve. L’échec coûte plus cher : la récupération reste ralentie 24 à 48 heures après.',
      'Pour le muscle, c’est moins favorable : plus une série finit près de l’échec, plus elle fait grossir. À charge légère, des séries arrêtées un peu au-delà de la moitié des reps possibles n’ont presque rien donné (+2,8 %, contre +7,8 % en allant à l’échec).',
      'Et 60 % n’a pas le même sens partout : sur 10 tractions tu gardes 4 reps en réserve, sur 30 squats tu en gardes 12. Le chiffre de 60 % lui-même ne sort d’aucune étude.',
    ],
    setting: (settings) => `Ton réglage : ${percent(settings.startFraction)} (« Cible après un test »).`,
    sources: ['grgic2022', 'robinson2024', 'moran2017', 'lasevicius2022'],
  },
  {
    id: 'amrap',
    title: 'Une série max pour finir',
    level: 'partial',
    does: 'Au dernier tour, chaque mouvement se fait en série max : autant de reps propres que possible.',
    text: [
      'C’est la série qui travaille le plus. Avec une charge légère, le muscle progresse autant qu’avec du lourd, à condition d’aller près de l’échec : c’est ce que fait cette série, et elle seule.',
      'C’est aussi une mesure. Quand on estime ses reps en réserve, on se trompe d’environ une rep en moyenne, et davantage sur les longues séries. Une vraie série max ne demande aucune estimation.',
      'Régler l’entraînement sur la performance du jour donne des gains de force comparables à ceux d’un plan fixé d’avance. La règle exacte de l’appli, elle, n’a pas été testée.',
      'Limite : cette série arrive après deux tours. Elle mesure ta forme du jour autant que ton niveau.',
    ],
    sources: ['lopez2021', 'halperin2022', 'hickmott2022', 'larsen2021'],
  },
  {
    id: 'progression',
    title: 'La cible monte de 1, ou baisse de 1',
    level: 'practice',
    does: 'Si ta série max dépasse la cible d’au moins 3 reps, la cible monte de 1. Si tu rates une série à la cible, ou si ta série max passe sous la cible, elle baisse de 1. Sinon elle ne bouge pas.',
    text: [
      'Progresser en ajoutant des reps plutôt que de la charge marche à peu près aussi bien, d’après deux essais de 8 à 10 semaines. Ils portaient sur des séries moyennes : rien ne dit que cela tient jusqu’à 40 ou 50 reps.',
      'Les chiffres 3 et 1, eux, n’ont jamais été testés. La marge évite de monter sur un simple bon jour : sur des tests de 15 secondes de pompes et de tractions allégées, le plus petit écart qu’on distingue du hasard est de 2 reps.',
      'Une marge de 3 est nette pour 8 tractions ; pour 40 pompes, elle est peut-être dans le bruit. Pour les squats et le gainage, les valeurs de départ (pas de 2, marge de 10 reps ou de 8 s) sont provisoires : ajuste-les après quelques séances.',
    ],
    setting: (settings) => {
      const { step, raiseMargin } = settings.progression.pullup;
      return `Ton réglage pour les tractions : +${step} si la série max dépasse de ${raiseMargin} (« Progression »).`;
    },
    sources: ['plotkin2022', 'chaves2024', 'negrete2010'],
  },
  {
    id: 'circuit',
    title: 'En circuit, avec 90 secondes de repos',
    level: 'established',
    does: 'Les mouvements s’enchaînent en tours, avec 90 s entre deux séries. Le même mouvement ne revient qu’une dizaine de minutes plus tard.',
    text: [
      'Pour le muscle, se reposer plus d’une minute aide un peu ; au-delà de 90 s, on ne voit plus de différence (synthèse de 9 études).',
      'Alterner une poussée et un tirage permet de faire au moins autant de travail en moins de temps, au prix d’un peu plus de fatigue.',
      'Réserve : tractions, rowing et gainage à la barre fatiguent la même prise. Quand ils se suivent, elle ne se repose que 90 s. L’ordre des mouvements se change dans Réglages.',
    ],
    setting: (settings) => `Ton réglage : ${settings.restSeconds} s entre deux séries.`,
    sources: ['singer2024', 'robbins2010', 'paz2017'],
  },
  {
    id: 'volume',
    title: 'Trois tours par séance',
    level: 'partial',
    does: 'Par mouvement : deux séries à la cible, puis la série max.',
    text: [
      'Plus on fait de séries dans la semaine, plus on progresse, mais chaque série ajoutée rapporte moins que la précédente, surtout pour la force (synthèse de 67 études).',
      'Une seule série par mouvement est vraiment dure. Une revue conseille au moins quatre séries par groupe musculaire et par semaine. En trois séances, le programme de départ en compte 18 pour le tirage, 9 pour la poussée et 6 pour chaque autre zone, dont un tiers de séries max.',
      'Le nombre de séances compte surtout parce qu’il ajoute du volume. Avec si peu par séance, c’est lui qui fait la dose. L’appli n’impose aucun rythme : trois séances par semaine, avec un jour entre deux, font un tour complet du programme. C’est une suggestion, pas un résultat d’étude.',
    ],
    setting: (settings) => `Ton réglage : ${tours(settings.setsPerExercise)} par séance.`,
    sources: ['pelland2026', 'ralston2017', 'iversen2021', 'schoenfeld2019'],
  },
  {
    id: 'floor',
    title: 'La séance plancher',
    level: 'partial',
    does: 'Un seul tour à la cible, une dizaine de minutes, sans série max. Elle compte comme séance faite et ne change aucune cible.',
    text: [
      'Garder ses acquis demande peu : chez de jeunes adultes, un tiers et même un neuvième du volume habituel a suffi à conserver le muscle pendant 32 semaines. La condition est de garder l’intensité. Or les séries à la cible sont faciles : la séance plancher entretient moins qu’une séance courte mais dure.',
      'Son vrai rôle est de garder l’habitude. Dans l’étude de référence, rater une occasion ne cassait pas une habitude en train de se former, et il fallait de 18 à 254 jours pour qu’un geste devienne automatique. Les gestes simples le deviennent plus vite.',
      'En revanche, aucune étude longue ne montre qu’une « séance minimum » rend plus assidu. C’est un conseil répandu et plausible, pas un fait établi.',
    ],
    setting: (settings) => `Ton réglage : ${tours(settings.floorSets)} en séance plancher.`,
    sources: ['bickel2011', 'spiering2021', 'lally2010', 'gardner2012'],
  },
  {
    id: 'tests',
    title: 'Les tests de max',
    level: 'partial',
    does: 'Un échauffement, une seule tentative par mouvement, 5 minutes de repos entre deux tests.',
    text: [
      'Trois à cinq minutes de repos permettent de refaire un effort maximal dans de bonnes conditions.',
      'S’échauffer améliore la performance dans la plupart des études (79 % des mesures d’une synthèse). Aucune n’a regardé s’il évite les blessures pour le haut du corps.',
      'L’ordre compte : un mouvement placé tard dans la séance donne moins de reps. Les pompes, testées après les dips, sont sans doute un peu sous-estimées. L’appli teste toujours dans le même ordre, pour que tes max restent comparables d’un test à l’autre.',
    ],
    setting: (settings) => `Ton réglage : ${settings.testRestSeconds} s entre deux tests.`,
    sources: ['desalles2009', 'willardson2005', 'fradkin2010', 'mccrary2015', 'simao2012'],
  },
  {
    id: 'extra',
    title: 'Squats et gainage à la barre',
    level: 'practice',
    does: 'Sur la même règle que les autres. Le gainage se compte en secondes.',
    text: [
      'Les squats au poids du corps deviennent vite légers. Or les charges légères donnent nettement moins de force que les lourdes, et à très faible charge le muscle grossit moins. Plus tu montes en reps, plus le travail tire vers l’endurance. Un essai sur des squats au poids du corps les rendait plus durs, jusqu’à une jambe, au lieu d’ajouter des reps ; il ne comptait que 13 personnes.',
      'Pour le gainage jambes relevées, je n’ai trouvé aucune étude sur cette tenue. Le travail statique renforce bien, mais surtout dans la position travaillée et quand l’effort est intense. Tenir de plus en plus longtemps tire vers l’endurance, et il est probable que la prise ou les fléchisseurs de hanche lâchent avant les abdos.',
    ],
    sources: ['lopez2021', 'lasevicius2018', 'wei2023', 'oranchuk2019', 'lum2019'],
  },
  {
    id: 'feeling',
    title: 'Le ressenti sur 10',
    level: 'partial',
    does: 'Tu peux noter chaque séance de 1 à 10. La note reste dans l’historique et ne change aucune cible.',
    text: [
      'Noter l’effort d’une séance sur 10 est un outil validé et fiable, y compris en musculation, quand la question est : à quel point c’était dur ?',
      '« Ressenti » est plus vague. Pour des notes comparables d’une séance à l’autre, garde toujours le même sens : 1 très facile, 10 maximal.',
    ],
    sources: ['haddad2017', 'day2004'],
  },
]);

export const METHOD_LIMITS = Object.freeze([
  ['Le muscle.', 'Deux séries sur trois s’arrêtent loin de l’échec, là où elles font le moins grossir.'],
  ['La force maximale.', 'Sans charge, tout glisse vers beaucoup de reps légères. Les variantes plus dures repoussent cette limite ; le lest n’est pas prévu.'],
  ['La priorité au tirage.', 'Deux fois plus de tirage que de poussée : un choix pour rattraper un retard, à rééquilibrer dans Réglages une fois le retard comblé.'],
  ['Le rythme.', 'Rien n’impose un nombre de séances par semaine.'],
  ['La preuve d’ensemble.', 'Le programme complet n’a jamais été testé.'],
]);

export const METHOD_LEVERS = Object.freeze({
  intro: 'Tout se règle dans Réglages, sans rien changer d’autre :',
  items: [
    'Monter « Cible après un test » vers 70 ou 80 % rapproche tes séries de l’échec. Le changement compte à ton prochain test. Si c’est trop, tu rateras des séries et la cible redescendra d’elle-même.',
    'Ajouter un tour ajoute une série à la cible par mouvement.',
    'Faire trois séances par semaine plutôt que deux ajoute une série max par mouvement.',
  ],
  outro: 'Ce sont des pistes cohérentes avec les études citées, pas des prescriptions.',
});

// by: authors as shown, in: journal, what: the kind of study in a few words.
export const SOURCES = Object.freeze({
  grgic2022: { by: 'Grgic et al.', year: 2022, in: 'J Sport Health Sci', what: 'synthèse de 15 études, échec ou non', doi: '10.1016/j.jshs.2021.01.007' },
  robinson2024: { by: 'Robinson et al.', year: 2024, in: 'Sports Med', what: 'reps en réserve, force et muscle', doi: '10.1007/s40279-024-02069-2' },
  moran2017: { by: 'Morán-Navarro et al.', year: 2017, in: 'Eur J Appl Physiol', what: 'récupération après l’échec', doi: '10.1007/s00421-017-3725-7' },
  lasevicius2022: { by: 'Lasevicius et al.', year: 2022, in: 'J Strength Cond Res', what: 'charge légère, avec ou sans échec', doi: '10.1519/JSC.0000000000003454' },
  lopez2021: { by: 'Lopez et al.', year: 2021, in: 'Med Sci Sports Exerc', what: 'synthèse de 28 études, charges légères ou lourdes', doi: '10.1249/MSS.0000000000002585' },
  halperin2022: { by: 'Halperin et al.', year: 2022, in: 'Sports Med', what: 'peut-on estimer ses reps en réserve ? 12 études', doi: '10.1007/s40279-021-01559-x' },
  hickmott2022: { by: 'Hickmott et al.', year: 2022, in: 'Sports Med Open', what: 'synthèse, charge ajustée ou fixée', doi: '10.1186/s40798-021-00404-9' },
  larsen2021: { by: 'Larsen et al.', year: 2021, in: 'PeerJ', what: 'revue de 14 études sur l’ajustement', doi: '10.7717/peerj.10663' },
  plotkin2022: { by: 'Plotkin et al.', year: 2022, in: 'PeerJ', what: 'ajouter des reps ou de la charge, 8 semaines', doi: '10.7717/peerj.14142' },
  chaves2024: { by: 'Chaves et al.', year: 2024, in: 'Int J Sports Med', what: 'ajouter des reps ou de la charge, 10 semaines', doi: '10.1055/a-2256-5857' },
  negrete2010: { by: 'Negrete et al.', year: 2010, in: 'J Strength Cond Res', what: 'fiabilité de tests de pompes et de tractions allégées', doi: '10.1519/JSC.0b013e3181e7259c' },
  singer2024: { by: 'Singer et al.', year: 2024, in: 'Front Sports Act Living', what: 'synthèse de 9 études sur le repos', doi: '10.3389/fspor.2024.1429789' },
  robbins2010: { by: 'Robbins et al.', year: 2010, in: 'J Strength Cond Res', what: 'alterner poussée et tirage', doi: '10.1519/JSC.0b013e3181e3826e' },
  paz2017: { by: 'Paz et al.', year: 2017, in: 'J Strength Cond Res', what: 'séries alternées, volume et fatigue', doi: '10.1519/JSC.0000000000001059' },
  pelland2026: { by: 'Pelland et al.', year: 2026, in: 'Sports Med', what: 'synthèse de 67 études, volume et fréquence', doi: '10.1007/s40279-025-02344-w' },
  ralston2017: { by: 'Ralston et al.', year: 2017, in: 'Sports Med', what: 'synthèse, nombre de séries et force', doi: '10.1007/s40279-017-0762-7' },
  iversen2021: { by: 'Iversen et al.', year: 2021, in: 'Sports Med', what: 'revue, s’entraîner en peu de temps', doi: '10.1007/s40279-021-01490-1' },
  schoenfeld2019: { by: 'Schoenfeld et al.', year: 2019, in: 'J Sports Sci', what: 'synthèse de 25 études sur la fréquence', doi: '10.1080/02640414.2018.1555906' },
  bickel2011: { by: 'Bickel et al.', year: 2011, in: 'Med Sci Sports Exerc', what: 'essai, garder ses acquis avec moins', doi: '10.1249/MSS.0b013e318207c15d' },
  spiering2021: { by: 'Spiering et al.', year: 2021, in: 'J Strength Cond Res', what: 'revue, la dose minimale d’entretien', doi: '10.1519/JSC.0000000000003964' },
  lally2010: { by: 'Lally et al.', year: 2010, in: 'Eur J Soc Psychol', what: 'comment se forme une habitude, 96 personnes', doi: '10.1002/ejsp.674' },
  gardner2012: { by: 'Gardner et al.', year: 2012, in: 'Br J Gen Pract', what: 'commentaire sur la formation des habitudes', doi: '10.3399/bjgp12X659466' },
  desalles2009: { by: 'de Salles et al.', year: 2009, in: 'Sports Med', what: 'revue sur le repos entre les séries', doi: '10.2165/11315230-000000000-00000' },
  willardson2005: { by: 'Willardson et Burkett', year: 2005, in: 'J Strength Cond Res', what: 'repos de 1, 2 ou 5 minutes', doi: '10.1519/R-13853.1' },
  fradkin2010: { by: 'Fradkin et al.', year: 2010, in: 'J Strength Cond Res', what: 'synthèse de 32 études sur l’échauffement', doi: '10.1519/JSC.0b013e3181c643a0' },
  mccrary2015: { by: 'McCrary et al.', year: 2015, in: 'Br J Sports Med', what: 'revue, échauffement du haut du corps', doi: '10.1136/bjsports-2014-094228' },
  simao2012: { by: 'Simão et al.', year: 2012, in: 'Sports Med', what: 'revue sur l’ordre des exercices', doi: '10.2165/11597240-000000000-00000' },
  lasevicius2018: { by: 'Lasevicius et al.', year: 2018, in: 'Eur J Sport Sci', what: 'essai, de 20 à 80 % de la charge max', doi: '10.1080/17461391.2018.1450898' },
  wei2023: { by: 'Wei et al.', year: 2023, in: 'Sci Rep', what: 'essai, squats au poids du corps, 13 personnes', doi: '10.1038/s41598-023-40319-x' },
  oranchuk2019: { by: 'Oranchuk et al.', year: 2019, in: 'Scand J Med Sci Sports', what: 'revue de 26 études sur le travail statique', doi: '10.1111/sms.13375' },
  lum2019: { by: 'Lum et Barbosa', year: 2019, in: 'Int J Sports Med', what: 'revue sur le travail statique', doi: '10.1055/a-0863-4539' },
  haddad2017: { by: 'Haddad et al.', year: 2017, in: 'Front Neurosci', what: 'revue de 36 études sur la note d’effort', doi: '10.3389/fnins.2017.00612' },
  day2004: { by: 'Day et al.', year: 2004, in: 'J Strength Cond Res', what: 'la note d’effort en musculation', doi: '10.1519/R-13113.1' },
});

export function sourceUrl(source) {
  return `https://doi.org/${source.doi}`;
}
