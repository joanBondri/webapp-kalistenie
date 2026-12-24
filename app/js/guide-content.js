// How to do each movement strictly. Display text only. What makes a rep count is `criteria` in
// labels.js, shown everywhere; here: how to set up, how to move, what cancels a rep, one cue.

export const STRICT_RULES = Object.freeze([
  'Une rep douteuse ne compte pas.',
  'La série s’arrête à la première rep ratée, même s’il te reste de la force.',
  'Moins de reps propres valent mieux : ta cible s’adaptera toute seule.',
  'Une douleur vive ou dans une articulation : arrête le mouvement.',
]);

export const GUIDES = Object.freeze({
  pullup: {
    setup: ['Mains un peu plus larges que les épaules, paumes vers l’avant', 'Suspendu, bras tendus, pieds décollés', 'Abdos et fessiers serrés, jambes immobiles'],
    move: ['Baisse d’abord les épaules, loin des oreilles', 'Tire les coudes vers les hanches', 'Passe le menton au-dessus de la barre sans tendre le cou', 'Redescends en 2 secondes, jusqu’aux bras tendus'],
    faults: ['Menton au niveau de la barre, pas au-dessus', 'Bras encore pliés avant de repartir', 'Coup de genoux ou balancement', 'Descente lâchée d’un coup'],
    cue: 'Pense à amener ta poitrine vers la barre, pas ton menton.',
  },
  chinup: {
    setup: ['Mains à largeur d’épaules, paumes vers toi', 'Suspendu, bras tendus, pieds décollés', 'Abdos et fessiers serrés'],
    move: ['Baisse d’abord les épaules', 'Tire les coudes vers le bas, près du corps', 'Passe le menton au-dessus de la barre', 'Redescends en 2 secondes, jusqu’aux bras tendus'],
    faults: ['Bras encore pliés en bas', 'Épaules qui roulent vers l’avant en haut', 'Élan des jambes', 'Menton tendu pour atteindre la barre'],
    cue: 'Garde la poitrine ouverte en haut. Si tes poignets ou tes coudes tirent, resserre ou élargis un peu la prise.',
  },
  negpullup: {
    setup: ['Monte sur un banc ou saute pour partir menton au-dessus de la barre', 'Prise un peu plus large que les épaules, paumes vers l’avant', 'Corps immobile avant de commencer à descendre'],
    move: ['Descends en 5 secondes, à vitesse régulière', 'Freine surtout la fin, quand les bras se tendent', 'Repose les pieds, puis remonte sans tirer'],
    faults: ['Descente en moins de 5 secondes', 'Chute dans la deuxième moitié', 'Arrêt avant les bras tendus'],
    cue: 'Compte à voix haute. Quand tu ne contrôles plus les 5 secondes, la série est finie.',
  },
  archerpullup: {
    setup: ['Prise très large, paumes vers l’avant', 'Suspendu, bras tendus', 'Corps serré'],
    move: ['Tire vers une main, l’autre bras reste tendu', 'Amène le menton au-dessus de la barre, près de la main qui tire', 'Redescends au centre en 2 secondes', 'Change de côté'],
    faults: ['Le bras tendu se plie et aide', 'Rotation du corps', 'Un côté monte moins haut que l’autre'],
    cue: 'Le bras tendu guide, il ne tire presque pas. Le côté faible donne le nombre de reps.',
  },
  row: {
    setup: ['Barre à hauteur de hanches environ, vérifie qu’elle est solide', 'Mains un peu plus larges que les épaules, paumes vers l’avant', 'Talons au sol, corps droit des talons à la tête, fessiers serrés'],
    move: ['Serre les omoplates', 'Tire la poitrine jusqu’à toucher la barre', 'Marque un court arrêt en haut', 'Redescends en 2 secondes, bras tendus'],
    faults: ['Hanches qui tombent ou qui donnent de l’élan', 'Poitrine qui ne touche pas la barre', 'Tête qui part en avant', 'Bras non tendus en bas'],
    cue: 'Ton corps est une planche. Plus tu es à l’horizontale, plus c’est dur ; garde la même position d’une séance à l’autre.',
  },
  elevatedrow: {
    setup: ['Pieds sur un banc stable, à hauteur de la barre', 'Mains un peu plus larges que les épaules', 'Corps droit, fessiers et abdos serrés'],
    move: ['Serre les omoplates', 'Tire la poitrine jusqu’à toucher la barre', 'Marque un court arrêt en haut', 'Redescends en 2 secondes, bras tendus'],
    faults: ['Bassin qui s’affaisse', 'Élan des hanches', 'Poitrine qui ne touche pas la barre'],
    cue: 'Si ton bassin tombe, reviens aux pieds au sol : les abdos lâchent avant le dos.',
  },
  dip: {
    setup: ['En appui sur les barres, bras tendus', 'Épaules basses, loin des oreilles', 'Corps serré, buste légèrement penché vers l’avant'],
    move: ['Descends en 2 secondes, coudes vers l’arrière', 'Va jusqu’à l’épaule au niveau du coude, pas plus bas si l’épaule tire', 'Pousse jusqu’aux bras tendus', 'Stabilise avant de repartir'],
    faults: ['Descente trop courte', 'Coudes non tendus en haut', 'Épaules qui montent vers les oreilles', 'Rebond en bas ou balancement des jambes'],
    cue: 'La profondeur se perd en premier avec la fatigue. Filme une série de côté pour vérifier.',
  },
  slowdip: {
    setup: ['En appui sur les barres, bras tendus', 'Épaules basses, corps serré'],
    move: ['Descends en 4 secondes, à vitesse régulière', 'Arrive à l’épaule au niveau du coude, sans rebond', 'Remonte jusqu’aux bras tendus', 'Stabilise avant de repartir'],
    faults: ['Descente en moins de 4 secondes', 'Fin de descente lâchée', 'Coudes non tendus en haut'],
    cue: 'Compte à voix haute. C’est la descente qui fait le travail.',
  },
  pushup: {
    setup: ['Mains un peu plus larges que les épaules', 'Corps droit des talons à la tête', 'Fessiers et abdos serrés, regard vers le sol'],
    move: ['Descends en 2 secondes, coudes à environ 45° du corps', 'Va jusqu’à la poitrine à un poing du sol', 'Pousse jusqu’aux bras tendus', 'Repars sans te reposer en haut'],
    faults: ['Bassin qui tombe ou fesses en l’air', 'Demi-descente', 'Coudes écartés à angle droit', 'Tête qui plonge avant la poitrine'],
    cue: 'Pose un objet haut d’un poing sous ta poitrine : pas touché, pas compté.',
  },
  declinepushup: {
    setup: ['Pieds sur un banc stable', 'Mains un peu plus larges que les épaules', 'Corps droit, fessiers et abdos serrés'],
    move: ['Descends en 2 secondes, coudes à environ 45° du corps', 'Va jusqu’à la poitrine à un poing du sol', 'Pousse jusqu’aux bras tendus'],
    faults: ['Bas du dos qui se creuse', 'Front qui touche avant que la poitrine descende', 'Bras non tendus en haut'],
    cue: 'Serre les fessiers du début à la fin : c’est ce qui garde le dos plat.',
  },
  archerpushup: {
    setup: ['Mains très écartées, doigts légèrement vers l’extérieur', 'Corps droit, fessiers et abdos serrés'],
    move: ['Descends vers une main, l’autre bras reste tendu', 'Amène la poitrine près de cette main, à un poing du sol', 'Pousse avec le bras plié jusqu’en haut', 'Change de côté'],
    faults: ['Le bras tendu se plie', 'Bassin qui tourne', 'Un côté descend moins que l’autre'],
    cue: 'Garde les hanches face au sol. Le côté faible donne le nombre de reps.',
  },
  pike: {
    setup: ['Mains à largeur d’épaules, hanches hautes, corps en V inversé', 'Jambes aussi tendues que possible, talons décollés si besoin', 'Tête entre les bras, regard vers les pieds'],
    move: ['Descends la tête en 2 secondes, un peu devant les mains', 'Arrête-toi juste avant le sol', 'Repousse vers l’arrière et le haut, jusqu’aux bras tendus'],
    faults: ['Hanches qui descendent : ça devient une pompe', 'Coudes qui s’ouvrent sur les côtés', 'Tête qui descend entre les mains au lieu de devant', 'Demi-descente'],
    cue: 'Tête et mains dessinent un triangle au sol. Les hanches restent en l’air tout le temps.',
  },
  elevatedpike: {
    setup: ['Pieds sur un banc stable, mains au sol à largeur d’épaules', 'Recule les mains jusqu’à avoir les hanches au-dessus des épaules', 'Abdos serrés'],
    move: ['Descends la tête en 2 secondes, un peu devant les mains', 'Arrête-toi juste avant le sol', 'Repousse jusqu’aux bras tendus'],
    faults: ['Hanches qui reculent vers le banc', 'Dos qui se creuse', 'Tête qui tape le sol'],
    cue: 'Garde le contrôle en bas : arrête la série avant de ne plus pouvoir freiner.',
  },
  squat: {
    setup: ['Pieds à largeur d’épaules, pointes légèrement ouvertes', 'Poids réparti sur tout le pied', 'Buste droit, abdos serrés'],
    move: ['Descends en 2 secondes, hanches vers l’arrière et le bas', 'Garde les genoux dans l’axe des pieds', 'Va jusqu’aux hanches au niveau des genoux', 'Remonte jusqu’aux jambes tendues'],
    faults: ['Descente trop courte', 'Talons qui se décollent', 'Genoux qui rentrent vers l’intérieur', 'Dos qui s’arrondit', 'Rebond en bas'],
    cue: 'Un banc de la bonne hauteur sert de repère : effleure-le, ne t’assieds pas.',
  },
  bulgarian: {
    setup: ['Dessus du pied arrière posé sur un banc', 'Pied avant assez loin pour garder le talon au sol', 'Buste droit ou légèrement penché, hanches de face'],
    move: ['Descends droit vers le bas en 2 secondes', 'Va jusqu’à la cuisse avant à l’horizontale', 'Pousse dans le talon avant pour remonter', 'Fais toutes les reps, puis change de jambe'],
    faults: ['Poussée avec la jambe arrière', 'Talon avant qui se décolle', 'Genou avant qui rentre', 'Descente trop courte'],
    cue: 'Commence par ta jambe faible et fais le même nombre de l’autre côté.',
  },
  pistol: {
    setup: ['Debout sur une jambe, l’autre tendue devant', 'Bras devant toi pour l’équilibre', 'Talon bien ancré au sol'],
    move: ['Descends en 2 à 3 secondes, hanches vers l’arrière', 'Va jusqu’en bas, sans t’écraser', 'Remonte sans élan', 'Fais toutes les reps, puis change de jambe'],
    faults: ['Talon qui se décolle', 'Genou qui rentre', 'L’autre pied touche le sol', 'Chute dans la fin de la descente'],
    cue: 'Tiens légèrement un poteau au début si tu perds l’équilibre, mais ne tire pas dessus.',
  },
  bridge: {
    setup: ['Sur le dos, genoux pliés, pieds à plat à largeur de hanches', 'Talons un peu plus loin des fesses que d’habitude, pour l’arrière des cuisses', 'Bras le long du corps, bas du dos au sol'],
    move: ['Pousse dans les talons', 'Monte jusqu’aux épaules, hanches et genoux alignés', 'Serre les fessiers une seconde', 'Redescends en 2 secondes'],
    faults: ['Dos cambré en haut', 'Hanches qui n’arrivent pas à l’alignement', 'Pas d’arrêt en haut', 'Poussée sur la pointe des pieds'],
    cue: 'Tu dois sentir les fessiers et l’arrière des cuisses, pas le bas du dos.',
  },
  singlebridge: {
    setup: ['Sur le dos, un pied à plat, l’autre jambe levée', 'Bas du dos au sol, hanches de niveau'],
    move: ['Pousse dans le talon', 'Monte jusqu’aux épaules, hanches et genou alignés', 'Serre une seconde en haut', 'Redescends en 2 secondes', 'Fais toutes les reps, puis change de jambe'],
    faults: ['Une hanche plus basse que l’autre', 'Dos cambré', 'Élan de la jambe levée'],
    cue: 'Pose les mains sur tes hanches pour sentir si elles restent de niveau.',
  },
  lhang: {
    setup: ['Suspendu à la barre, bras tendus', 'Épaules actives, loin des oreilles', 'Corps immobile avant de lever les jambes'],
    move: ['Lève les jambes tendues à l’horizontale', 'Bascule le bassin vers toi pour sentir les abdos', 'Tiens sans bouger, en respirant'],
    faults: ['Jambes sous l’horizontale : le temps s’arrête là', 'Genoux qui se plient', 'Balancement', 'Respiration bloquée'],
    cue: 'Note le temps où tes jambes étaient vraiment à l’horizontale, pas celui où tu as lâché la barre.',
  },
  legraise: {
    setup: ['Suspendu à la barre, bras tendus', 'Épaules actives, loin des oreilles', 'Jambes tendues et serrées'],
    move: ['Monte les jambes sans élan, jusqu’à l’horizontale au moins', 'Enroule le bassin vers toi en fin de montée', 'Redescends en 2 secondes', 'Reviens immobile avant de repartir'],
    faults: ['Balancement entre deux reps', 'Genoux pliés', 'Jambes sous l’horizontale', 'Descente lâchée'],
    cue: 'Sans enrouler le bassin, ce sont surtout les hanches qui travaillent.',
  },
  toestobar: {
    setup: ['Suspendu à la barre, bras tendus', 'Épaules actives, corps immobile'],
    move: ['Monte les jambes, aussi tendues que possible', 'Enroule le bassin jusqu’à toucher la barre avec les pieds', 'Redescends en 2 à 3 secondes', 'Reviens immobile avant de repartir'],
    faults: ['Élan du corps', 'Pieds qui ne touchent pas la barre', 'Genoux qui plient franchement', 'Descente lâchée'],
    cue: 'Si tu dois te balancer pour toucher, reviens aux relevés de jambes.',
  },
});
