import { needsTest } from '../engine.js';
import { button, h } from '../ui.js';

export function render(app) {
  const start = (type) => () => app.navigate('session', { start: type });
  let actions;
  if (app.doc.active) {
    actions = [button('Reprendre', () => app.navigate('session'), 'primary')];
  } else if (needsTest(app.state())) {
    actions = [button('Séance 0 : tester mes max', start('test'), 'primary'), button('Réglages', () => app.navigate('settings'))];
  } else {
    actions = [
      button('Démarrer la séance', start('normal'), 'primary'),
      button('Séance plancher', start('floor')),
      button('Historique', () => app.navigate('history')),
      button('Réglages', () => app.navigate('settings')),
    ];
  }
  return h(
    'section',
    { class: 'screen' },
    h('h1', {}, 'Calisthénie'),
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, actions),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
