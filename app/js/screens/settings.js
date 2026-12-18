import { eraseAll, exportData, importData, showResult } from '../data-actions.js';
import { button, h, plural } from '../ui.js';

function countLabel(doc) {
  const count = doc.sessions.length;
  return count === 0 ? 'Aucune séance enregistrée.' : `${plural(count, 'séance')} ${count > 1 ? 'enregistrées' : 'enregistrée'}.`;
}

export function render(app) {
  const count = h('p', {}, countLabel(app.doc));
  const status = h('p', { class: 'status', role: 'status' });
  const details = h('ul', { class: 'details', hidden: true });

  const run = (action) => async () => {
    showResult(status, details, null);
    const result = await action(app);
    count.textContent = countLabel(app.doc);
    showResult(status, details, result);
  };

  return h(
    'section',
    { class: 'screen' },
    h('div', { class: 'topbar' }, button('← Accueil', () => app.navigate('home'), 'small')),
    h('h1', {}, 'Réglages'),
    h('h2', {}, 'Sauvegarde'),
    count,
    h('p', { class: 'muted small-text' }, 'L’export est ta seule sauvegarde : range le fichier dans Fichiers ou iCloud.'),
    status,
    details,
    h('div', { class: 'spacer' }),
    h(
      'div',
      { class: 'actions' },
      button('Exporter mes données', run(exportData), 'primary'),
      button('Importer une sauvegarde', run(importData)),
      button('Tout effacer', run(eraseAll), 'danger'),
    ),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
