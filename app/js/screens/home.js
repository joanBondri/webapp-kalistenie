import { button, h } from '../ui.js';

export function render(app) {
  return h(
    'section',
    { class: 'screen' },
    h('h1', {}, 'Calisthénie'),
    h('p', { class: 'muted' }, 'Aucun test enregistré pour l’instant.'),
    h('div', { class: 'spacer' }),
    h(
      'div',
      { class: 'actions' },
      h('button', { type: 'button', class: 'button primary', disabled: true }, 'Séance 0 : tester mes max'),
      h('p', { class: 'muted small-text' }, 'La séance 0 arrive au prochain jalon.'),
      button('Réglages', () => app.navigate('settings')),
    ),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
