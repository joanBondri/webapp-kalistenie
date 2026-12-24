import { buildIcs, dateInputValue, fromInputs, googleCalendarUrl, nextSessionDate, sessionEvent, timeInputValue } from '../calendar.js';
import { needsTest, nextDay, replaceInProgram, variantSuggestions, weeklyBalance } from '../engine.js';
import { saveTextFile } from '../files.js';
import { activeProgress, backupReminder, lastDoneSession, nextSessionRows, relativeDay, sessionShape } from '../home-view.js';
import { ZONE_LABELS, exerciseName, formatAmount, sessionTitle } from '../labels.js';
import { copySettings } from '../schema.js';
import { abandonSession, getCurrent } from '../session.js';
import { openGuide } from './guide.js';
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
      h('p', { class: 'muted small-text' }, `${sessionTitle(session)} · ${startedLabel(session.startedAt, new Date())}`),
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

// Offers the harder variant of a movement that has become too easy. One at a time.
function variantCard(app, state, status) {
  const [suggestion] = variantSuggestions(state, app.doc.settings, app.doc.snoozed);
  if (!suggestion) return null;
  const { from, to, max } = suggestion;
  const commit = (doc) => {
    if (app.commit(doc).ok) app.navigate('home');
    else status.textContent = 'Impossible d’enregistrer. Réessaie.';
  };
  const accept = () => {
    const settings = copySettings(app.doc.settings);
    commit({ ...app.doc, settings: { ...settings, program: replaceInProgram(settings.program, from, to) } });
  };
  const snooze = () => commit({ ...app.doc, snoozed: { ...app.doc.snoozed, [from]: max } });
  return h(
    'div',
    { class: 'card home-variant' },
    h('h2', {}, 'Prêt pour plus dur ?'),
    h('p', {}, `${exerciseName(from)} : ton max est de ${formatAmount(from, max)}. Tu peux passer à « ${exerciseName(to)} ». Retour possible dans Réglages.`),
    h('div', { class: 'home-row' }, button('Pas encore', snooze), button('Passer', accept, 'home-accept')),
  );
}

// Choosing the date of the next session, then handing it to a calendar.
function planDialog(app, { day, rows, date }) {
  const dayInput = h('input', { type: 'date', class: 'home-date', value: dateInputValue(date), min: dateInputValue(new Date()), 'aria-label': 'Jour' });
  const timeInput = h('input', { type: 'time', class: 'home-date', value: timeInputValue(date), 'aria-label': 'Heure' });
  const status = h('p', { class: 'status error', role: 'alert' });

  // Stores the date and returns the event, or null after saying what is wrong.
  const keep = () => {
    const at = fromInputs(dayInput.value, timeInput.value);
    if (!at) {
      status.textContent = 'Choisis un jour et une heure.';
      return null;
    }
    if (!app.commit({ ...app.doc, plan: { at: at.toISOString(), chosenAt: new Date().toISOString() } }).ok) {
      status.textContent = 'Impossible d’enregistrer. Réessaie.';
      return null;
    }
    return sessionEvent({ day, movements: rows.map((row) => `${row.name} : ${row.target}`), date: at });
  };
  const toPhone = async () => {
    const event = keep();
    if (!event) return;
    try {
      if ((await saveTextFile(buildIcs(event, new Date()), `seance-${day}.ics`, ['text/calendar'])) !== 'cancelled') dialog.close();
    } catch {
      status.textContent = 'Le téléphone a refusé. Essaie Google Agenda.';
    }
  };
  const toGoogle = () => {
    const event = keep();
    if (!event) return;
    window.open(googleCalendarUrl(event), '_blank', 'noopener');
    dialog.close();
  };
  const dialog = h(
    'dialog',
    { class: 'confirm' },
    h('h2', {}, `Séance ${day}`),
    h('div', { class: 'home-dates' }, dayInput, timeInput),
    status,
    h('p', { class: 'muted small-text' }, 'L’app ne peut pas écrire dans l’Agenda de l’iPhone. Avec ton compte Google ajouté aux réglages Calendrier de l’iPhone, l’événement y apparaît aussi.'),
    h(
      'div',
      { class: 'actions' },
      button('Google Agenda', toGoogle, 'primary'),
      button('Partager le fichier (.ics)', toPhone),
      button('Garder la date ici seulement', () => keep() && dialog.close()),
      button('Annuler', () => dialog.close(), 'link'),
    ),
  );
  dialog.addEventListener('close', () => {
    dialog.remove();
    app.navigate('home');
  });
  document.body.append(dialog);
  dialog.showModal();
}

function balanceCard(app) {
  return h(
    'div',
    { class: 'home-balance' },
    h('h2', {}, 'Tes 7 derniers jours'),
    h('p', { class: 'muted small-text' }, 'Séries faites, sur celles prévues pour les séances A, B et C.'),
    h(
      'ul',
      {},
      weeklyBalance(app.doc.sessions, app.doc.settings, new Date()).map(({ zone, done, goal }) =>
        h('li', {}, h('span', {}, ZONE_LABELS[zone]), h('progress', { max: Math.max(goal, 1), value: Math.min(done, goal), 'aria-hidden': 'true' }), h('strong', {}, `${done} / ${goal}`)),
      ),
    ),
  );
}

// State C: the next session.
function nextSessionView(app, state, status) {
  const { settings } = app.doc;
  const last = lastDoneSession(app.doc.sessions);
  const day = nextDay(app.doc.sessions);
  const rows = nextSessionRows(state, settings, day);
  const reminder = backupReminder(app.doc, new Date());
  const { date, planned } = nextSessionDate(app.doc, last, new Date());
  const when = planned ? `Prévue ${formatShortDate(date.toISOString())} à\u00a0${TIME_FORMAT.format(date)}` : `Conseillée ${formatShortDate(date.toISOString())}`;

  const table = h(
    'table',
    { class: 'home-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Mouvement'), h('th', { scope: 'col' }, 'Cible'), h('th', { scope: 'col' }, 'Max'))),
    h(
      'tbody',
      {},
      rows.map((row) => h('tr', {}, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'home-movement', 'aria-label': `Bien faire : ${row.name}`, onclick: () => openGuide(row.exercise) }, row.name)), h('td', {}, row.target), h('td', {}, row.max))),
    ),
  );

  return [
    h(
      'div',
      { class: 'card home-next' },
      h('h2', {}, `Prochaine : séance ${day}`),
      h('p', { class: 'home-when' }, when),
      h('p', { class: 'muted small-text' }, sessionShape(settings)),
      table,
      h('p', { class: 'muted small-text' }, 'Touche un mouvement pour voir comment bien le faire.'),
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
    button(planned ? 'Changer la date' : 'Choisir la date et l’ajouter à mon agenda', () => planDialog(app, { day, rows, date }), 'link'),
    reminder ? button(`${reminder}. Exporter`, () => app.navigate('settings'), 'link') : null,
    status,
    variantCard(app, state, status),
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
    ),
    balanceCard(app),
    h('div', { class: 'spacer' }),
    h('div', { class: 'home-sticky' }, button(`Démarrer la séance ${day}`, () => app.navigate('session', { start: 'normal' }), 'primary')),
  ];
}

export function render(app) {
  const status = h('p', { class: 'status error', role: 'status' });
  let content;
  if (app.doc.active) {
    content = activeView(app, status);
  } else {
    const state = app.state();
    content = needsTest(state) ? testFirstView(app) : nextSessionView(app, state, status);
  }
  return h(
    'section',
    { class: 'screen home' },
    h('h1', {}, 'Calisthénie'),
    content,
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
  );
}
