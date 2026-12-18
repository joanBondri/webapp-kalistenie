// Shown instead of every other screen when the stored data cannot be used.
// Nothing is overwritten until the user picks an action here.

import { eraseAll, exportData, importData, showResult } from '../data-actions.js';
import { button, h } from '../ui.js';

const MESSAGES = {
  unavailable:
    'Le stockage de ce téléphone est inaccessible, donc l’appli ne peut rien enregistrer. Vérifie que la navigation privée est désactivée, puis réessaie.',
  newer:
    'Les données enregistrées viennent d’une version plus récente de l’appli. Recharge pour mettre l’appli à jour. Rien n’a été effacé.',
  corrupt: 'Les données enregistrées sont illisibles. Rien n’a été effacé.',
  invalid: 'Les données enregistrées sont illisibles. Rien n’a été effacé.',
};

export function render(app) {
  const error = app.loadError;
  const status = h('p', { class: 'status', role: 'status' });
  const details = h('ul', { class: 'details', hidden: true });

  const run = (action) => async () => {
    showResult(status, details, null);
    const result = await action(app);
    if (!app.loadError) {
      app.navigate('home');
      return;
    }
    showResult(status, details, result);
  };

  const retry = button('Réessayer', () => {
    app.load();
    app.navigate('home');
  }, 'primary');
  const reload = button('Recharger', () => location.reload(), 'primary');
  const hasRaw = typeof error.raw === 'string' && error.raw !== '';

  return h(
    'section',
    { class: 'screen' },
    h('h1', {}, 'Données illisibles'),
    h('p', {}, MESSAGES[error.code] ?? MESSAGES.invalid),
    status,
    details,
    h('div', { class: 'spacer' }),
    h(
      'div',
      { class: 'actions' },
      error.code === 'unavailable' ? retry : null,
      error.code === 'newer' ? reload : null,
      hasRaw ? button('Enregistrer une copie brute', run(exportData)) : null,
      error.code !== 'unavailable' ? button('Importer une sauvegarde', run(importData)) : null,
      error.code !== 'unavailable' ? button('Tout effacer', run(eraseAll), 'danger') : null,
    ),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
