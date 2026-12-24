// « La méthode »: what the app does, why, and how far research backs each choice.
// Static text from method-content.js, plus the user's current value where a choice is a setting.

import { LEVELS, METHOD_INTRO, METHOD_LEVERS, METHOD_LIMITS, METHOD_SECTIONS, SOURCES, sourceUrl } from '../method-content.js';
import { exerciseName, ZONE_LABELS } from '../labels.js';
import { EXERCISE_IDS, EXERCISES, ZONES } from '../schema.js';
import { openGuide } from './guide.js';
import { button, h } from '../ui.js';

function levelTag(level) {
  return h('span', { class: `method-level ${level}` }, LEVELS[level].label);
}

// Studies stay folded away: the page reads as text, and each link is a full-size tap target.
function sourceList(keys) {
  return h(
    'details',
    { class: 'method-sources' },
    h('summary', {}, h('span', {}, keys.length > 1 ? `Voir les ${keys.length} études` : 'Voir l’étude')),
    h(
      'ul',
      {},
      keys.map((key) => {
        const source = SOURCES[key];
        return h(
          'li',
          {},
          h(
            'a',
            { href: sourceUrl(source), target: '_blank', rel: 'noopener noreferrer' },
            h('strong', {}, `${source.by}, ${source.year}`),
            h('span', {}, `${source.what}. ${source.in}.`),
          ),
        );
      }),
    ),
  );
}

function section(entry, settings) {
  return h(
    'article',
    { class: 'card method-card' },
    h('h2', {}, entry.title),
    levelTag(entry.level),
    h('p', { class: 'method-does' }, entry.does),
    entry.text.map((paragraph) => h('p', {}, paragraph)),
    entry.setting ? h('p', { class: 'method-setting' }, entry.setting(settings)) : null,
    sourceList(entry.sources),
  );
}

export function render(app, params = {}) {
  const back = params.from === 'settings' ? button('← Réglages', () => app.navigate('settings'), 'small') : button('← Accueil', () => app.navigate('home'), 'small');
  return h(
    'section',
    { class: 'screen method' },
    h('div', { class: 'topbar' }, back),
    h('h1', {}, 'La méthode'),
    METHOD_INTRO.map((paragraph) => h('p', {}, paragraph)),
    h(
      'ul',
      { class: 'method-legend' },
      Object.keys(LEVELS).map((level) => h('li', {}, levelTag(level), h('span', {}, LEVELS[level].meaning))),
    ),
    h(
      'details',
      { class: 'card method-card' },
      h('summary', { class: 'method-movements' }, 'Bien faire chaque mouvement'),
      ZONES.map((zone) => [
        h('h3', {}, ZONE_LABELS[zone]),
        ...EXERCISE_IDS.filter((id) => EXERCISES[id].zone === zone).map((id) => button(exerciseName(id), () => openGuide(id))),
      ]).flat(),
    ),
    METHOD_SECTIONS.map((entry) => section(entry, app.doc.settings)),
    h(
      'article',
      { class: 'card method-card' },
      h('h2', {}, 'Ce que la méthode laisse de côté'),
      h('ul', { class: 'method-list' }, METHOD_LIMITS.map(([lead, text]) => h('li', {}, h('strong', {}, lead), ` ${text}`))),
    ),
    h(
      'article',
      { class: 'card method-card' },
      h('h2', {}, 'Si tu veux en tirer plus'),
      h('p', {}, METHOD_LEVERS.intro),
      h('ul', { class: 'method-list' }, METHOD_LEVERS.items.map((item) => h('li', {}, item))),
      h('p', { class: 'muted small-text' }, METHOD_LEVERS.outro),
    ),
    h('div', { class: 'actions' }, button('Ouvrir les réglages', () => app.navigate('settings'))),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
