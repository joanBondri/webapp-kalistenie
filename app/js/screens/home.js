import { needsTest } from '../engine.js';
import { activeProgress, lastDoneSession, nextSessionRows, relativeDay, sessionShape } from '../home-view.js';
import { SESSION_TYPE_LABELS } from '../labels.js';
import { abandonSession, getCurrent } from '../session.js';
import { button, confirmDialog, formatShortDate, h } from '../ui.js';

const TIME_FORMAT = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

function startedLabel(iso, now) {
  const day = relativeDay(iso, now);
  const date = day === 'aujourd’hui' || day === 'hier' ? day : `le ${formatShortDate(iso)}`;
  return `commencée ${date} à\u00a0${TIME_FORMAT.format(new Date(iso))}`;
}

function navRow(app) {
  return h(
    'div',
    { class: 'home-row' },
    button('Historique', () => app.navigate('history')),
    button('Réglages', () => app.navigate('settings')),
  );
}

// State A: a session is waiting to be resumed.
function activeView(app, status) {
  const current = getCurrent(app.doc);
  const { session } = current;
  const testDone = session.status === 'done';
  const sets = session.sets.length;

  const end = async () => {
    const confirmed = await confirmDialog(
      testDone
        ? {
            title: 'Terminer ici ?',
            message: 'Tes tests sont enregistrés. Le bloc volume restant ne sera pas fait.',
            confirmLabel: 'Terminer',
            cancelLabel: 'Annuler',
          }
        : {
            title: 'Abandonner la séance ?',
            message:
              sets > 0
                ? 'Les séries déjà faites sont gardées dans l’historique. Les cibles ne bougent pas.'
                : 'Aucune série n’est encore faite : la séance ne sera pas gardée.',
            confirmLabel: 'Abandonner',
            cancelLabel: 'Annuler',
            danger: true,
          },
    );
    if (!confirmed) return;
    const result = app.commit(abandonSession(app.doc, { now: new Date() }));
    if (result.ok) app.navigate('home');
    else status.textContent = 'Impossible d’enregistrer. Réessaie.';
  };

  return [
    h(
      'div',
      { class: 'card home-active' },
      h('h2', {}, 'Séance en cours'),
      h('p', { class: 'home-active-progress' }, activeProgress(current)),
      h('p', { class: 'muted small-text' }, `${SESSION_TYPE_LABELS[session.type]} · ${startedLabel(session.startedAt, new Date())}`),
    ),
    status,
    h('div', { class: 'spacer' }),
    h(
      'div',
      { class: 'actions' },
      navRow(app),
      button(testDone ? 'Terminer ici' : 'Abandonner la séance', end, testDone ? '' : 'danger'),
      button('Reprendre', () => app.navigate('session'), 'primary'),
    ),
  ];
}

// State B: nothing tested yet.
function testFirstView(app) {
  const hasSessions = app.doc.sessions.length > 0;
  return [
    h('p', {}, 'Commence par tester tes max sur les cinq mouvements. Compte environ 30 minutes.'),
    button('Comment marche la méthode ?', () => app.navigate('method'), 'link'),
    h('div', { class: 'spacer' }),
    h(
      'div',
      { class: 'actions' },
      hasSessions ? navRow(app) : button('Réglages', () => app.navigate('settings')),
      button('Séance 0 : tester mes max', () => app.navigate('session', { start: 'test' }), 'primary'),
    ),
  ];
}

// State C: the next session.
function nextSessionView(app, state) {
  const { settings } = app.doc;
  const last = lastDoneSession(app.doc.sessions);
  const rows = nextSessionRows(state, settings);

  const table = h(
    'table',
    { class: 'home-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Mouvement'), h('th', { scope: 'col' }, 'Cible'), h('th', { scope: 'col' }, 'Max'))),
    h(
      'tbody',
      {},
      rows.map((row) => h('tr', {}, h('th', { scope: 'row' }, row.name), h('td', {}, row.target), h('td', {}, row.max))),
    ),
  );

  return [
    h(
      'div',
      { class: 'card home-next' },
      h('h2', {}, 'Prochaine séance'),
      h('p', { class: 'muted small-text' }, sessionShape(settings)),
      table,
      button('Pourquoi ces cibles ?', () => app.navigate('method'), 'link'),
    ),
    last
      ? h(
          'p',
          { class: 'home-last small-text' },
          `Dernière séance : ${formatShortDate(last.startedAt)}, `,
          h('strong', {}, relativeDay(last.startedAt, new Date())),
        )
      : null,
    h('div', { class: 'spacer' }),
    h(
      'div',
      { class: 'actions' },
      navRow(app),
      h(
        'div',
        { class: 'home-floor' },
        button('Séance plancher', () => app.navigate('session', { start: 'floor' })),
        h('p', { class: 'muted small-text' }, '1 tour, environ 10\u00a0min'),
      ),
      button('Démarrer la séance', () => app.navigate('session', { start: 'normal' }), 'primary'),
    ),
  ];
}

export function render(app) {
  const status = h('p', { class: 'status error', role: 'status' });
  let content;
  if (app.doc.active) {
    content = activeView(app, status);
  } else {
    const state = app.state();
    content = needsTest(state) ? testFirstView(app) : nextSessionView(app, state);
  }
  return h(
    'section',
    { class: 'screen home' },
    h('h1', {}, 'Calisthénie'),
    content,
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
