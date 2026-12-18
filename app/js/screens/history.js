import { formatDuration, maxRows, sessionSummary, setRows, sortNewestFirst } from '../history-view.js';
import { SESSION_STATUS_LABELS, SESSION_TYPE_LABELS, SET_KIND_LABELS } from '../labels.js';
import { deleteSession } from '../session.js';
import { button, confirmDialog, formatDate, formatShortDate, h } from '../ui.js';

const TIME_FORMAT = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

function maxTable(state) {
  return h(
    'table',
    { class: 'history-table' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { scope: 'col' }, 'Mouvement'),
        h('th', { scope: 'col' }, 'Actuel'),
        h('th', { scope: 'col' }, '1er test'),
        h('th', { scope: 'col' }, 'Écart'),
      ),
    ),
    h(
      'tbody',
      {},
      maxRows(state).map((row) =>
        h('tr', {}, h('th', { scope: 'row' }, row.name), h('td', {}, row.current), h('td', {}, row.first), h('td', {}, row.gap)),
      ),
    ),
  );
}

function sessionRow(app, session) {
  const title = [formatShortDate(session.startedAt), SESSION_TYPE_LABELS[session.type]].join(' · ');
  const summary = sessionSummary(session);
  return h(
    'li',
    {},
    h(
      'button',
      { type: 'button', class: 'history-row', onclick: () => app.navigate('history', { sessionId: session.id }) },
      h(
        'span',
        { class: 'history-row-title' },
        h('span', {}, title),
        session.status !== 'done' ? h('span', { class: 'history-badge' }, SESSION_STATUS_LABELS[session.status]) : null,
      ),
      summary.length > 0
        ? summary.map((line) => h('span', { class: 'history-row-line' }, line))
        : h('span', { class: 'history-row-line' }, 'Aucune série'),
    ),
  );
}

function listView(app) {
  const sessions = sortNewestFirst(app.doc.sessions);
  return h(
    'section',
    { class: 'screen history' },
    h('div', { class: 'topbar' }, button('← Accueil', () => app.navigate('home'), 'small')),
    h('h1', {}, 'Historique'),
    h('h2', {}, 'Mes max'),
    maxTable(app.state()),
    h('h2', {}, 'Séances'),
    sessions.length === 0
      ? h('p', { class: 'muted' }, 'Aucune séance pour l’instant.')
      : h('ul', { class: 'history-list' }, sessions.map((session) => sessionRow(app, session))),
  );
}

function setItem(row) {
  return h(
    'li',
    { class: 'history-set' },
    h(
      'div',
      { class: 'history-set-main' },
      h('span', { class: 'history-set-name' }, row.name),
      h('span', { class: 'history-set-result' }, row.result),
    ),
    h('p', { class: 'muted small-text' }, row.target ? `${SET_KIND_LABELS[row.kind]} de ${row.target}` : SET_KIND_LABELS[row.kind]),
    row.failNote ? h('p', { class: 'small-text' }, `Où ça a lâché : ${row.failNote}`) : null,
  );
}

function detailView(app, session) {
  const status = h('p', { class: 'status error', role: 'status' });
  const duration = formatDuration(session.startedAt, session.endedAt);

  const remove = async () => {
    const confirmed = await confirmDialog({
      title: 'Supprimer cette séance ?',
      message: 'C’est définitif. Tes max et tes cibles seront recalculés sans elle.',
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      danger: true,
    });
    if (!confirmed) return;
    const result = app.commit(deleteSession(app.doc, session.id));
    if (result.ok) app.navigate('history');
    else status.textContent = 'Impossible de supprimer. Réessaie.';
  };

  const facts = [
    `${formatDate(session.startedAt)} à ${TIME_FORMAT.format(new Date(session.startedAt))}`,
    [SESSION_STATUS_LABELS[session.status], duration].filter(Boolean).join(' · '),
    session.feeling ? `Ressenti : ${session.feeling}/10` : null,
  ].filter(Boolean);

  const sets = setRows(session);
  return h(
    'section',
    { class: 'screen history' },
    h('div', { class: 'topbar' }, button('← Historique', () => app.navigate('history'), 'small')),
    h('h1', {}, SESSION_TYPE_LABELS[session.type]),
    h('div', { class: 'history-facts' }, facts.map((fact) => h('p', {}, fact))),
    session.note ? h('p', { class: 'history-note' }, h('strong', {}, 'Note : '), session.note) : null,
    h('h2', {}, 'Séries'),
    sets.length === 0 ? h('p', { class: 'muted' }, 'Aucune série.') : h('ol', { class: 'history-sets' }, sets.map(setItem)),
    status,
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, button('Supprimer cette séance', remove, 'danger')),
  );
}

export function render(app, params = {}) {
  const session = params.sessionId ? app.doc.sessions.find((candidate) => candidate.id === params.sessionId) : null;
  return session ? detailView(app, session) : listView(app);
}
