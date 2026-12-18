import { button, h } from '../ui.js';

export function render(app) {
  return h(
    'section',
    { class: 'screen' },
    h('h1', {}, 'Séance'),
    h('p', { class: 'muted' }, 'Écran en construction.'),
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, button('Accueil', () => app.navigate('home'))),
  );
}
