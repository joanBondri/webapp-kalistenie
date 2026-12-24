// Session screen: shows the current step of the session in progress and moves it forward.
// One root element is kept for the whole session; each step redraws inside it.
// Every transition is written to storage before it is shown, so closing the app loses nothing.

import { nextDay, planSession, planVolumeBlock } from '../engine.js';
import { WARMUP_STEPS, isTimed } from '../labels.js';
import * as flow from '../session.js';
import {
  nextSetLabel,
  prefillFor,
  restEvents,
  sessionExercises,
  targetPreview,
  targetStates,
  volumePlanLines,
} from '../session-view.js';
import { createTicker, formatClock, isOver, remainingSeconds } from '../timer.js';
import { button, confirmDialog, h, stepper } from '../ui.js';
import { closeGuide, openGuide } from './guide.js';
import { feelingGrid, recapCard, setBrief, setContext, setHeader, submitSet } from './session-parts.js';
import { timedSetView } from './session-hold.js';

// Taps on a view that was drawn less than this long ago are ignored: a double tap never
// triggers two steps, as the main button sits at the same place from one view to the next.
const TAP_GUARD_MS = 400;
// Longer when the screen moved on by itself at the end of a rest: a tap aimed at « +30 s »
// a moment earlier must not validate the set that took its place.
const AUTO_GUARD_MS = 1200;
// The last seconds of a rest tint the screen: seen from a distance, it says to get back in place.
const REST_SOON_SECONDS = 10;
// A rest that ended longer ago than this, found when the app is reopened, no longer shows its colour.
const REST_END_COLOR_MS = 3000;
const ALERT_COLOR = '#ffd60a';
const SAVE_ERROR = 'Impossible d’enregistrer sur ce téléphone. Réessaie.';

function newId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function errorScreen(app, title, message) {
  return h(
    'section',
    { class: 'screen session' },
    h('h1', {}, title),
    h('p', {}, message),
    h('div', { class: 'spacer' }),
    h('div', { class: 'actions' }, button('Retour à l’accueil', () => app.navigate('home'), 'primary')),
  );
}

export function render(app, params = {}) {
  if (!app.doc.active) {
    if (!params.start) {
      // navigate() is still inserting this screen: go home once it is done.
      queueMicrotask(() => app.navigate('home'));
      return h('section', { class: 'screen' });
    }
    const day = params.start === 'test' ? null : nextDay(app.doc.sessions);
    let plannedSets;
    try {
      plannedSets = planSession(app.state(), app.doc.settings, params.start, day ?? undefined);
    } catch {
      return errorScreen(app, 'Séance impossible', 'Un mouvement n’a pas encore été testé. Commence par la séance 0.');
    }
    let next;
    try {
      next = flow.startSession(app.doc, { id: newId(), type: params.start, day, plannedSets, now: new Date() });
    } catch {
      return errorScreen(app, 'Séance impossible', 'La séance n’a pas pu démarrer.');
    }
    if (!app.commit(next).ok) {
      return errorScreen(app, 'Enregistrement impossible', 'La séance n’a pas pu être enregistrée sur ce téléphone.');
    }
  }
  return sessionScreen(app);
}

function sessionScreen(app) {
  const root = h('section', { class: 'screen session' });
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const themeColor = themeMeta?.getAttribute('content') ?? null;
  let drawnAt = 0;
  let guardMs = TAP_GUARD_MS;
  let shownKind = null;
  let ticker = null;
  let left = false;
  let local = { key: null };

  root.addEventListener(
    'click',
    (event) => {
      if (performance.now() - drawnAt < guardMs) {
        event.stopPropagation();
        event.preventDefault();
      }
    },
    true,
  );

  function stopTicker() {
    ticker?.stop();
    ticker = null;
    document.documentElement.classList.remove('session-soon');
  }

  // Full-screen colour signal, including the area under the status bar.
  function setAlert(on) {
    document.documentElement.classList.toggle('session-alert', on);
    if (themeMeta && themeColor !== null) themeMeta.setAttribute('content', on ? ALERT_COLOR : themeColor);
  }

  // The end-of-rest colour stays until the screen is touched: with the sound off it is the only signal.
  let restColor = false;
  const clearRestColor = () => {
    if (!restColor) return;
    restColor = false;
    setAlert(false);
  };
  document.addEventListener('pointerdown', clearRestColor, true);

  app.wakeLock.enable();
  app.onLeave(() => {
    left = true;
    closeGuide();
    document.removeEventListener('pointerdown', clearRestColor, true);
    stopTicker();
    setAlert(false);
    app.sound.stop();
    app.wakeLock.disable();
  });

  let errorLine = null;
  function showError(message) {
    if (errorLine) errorLine.textContent = message;
  }

  // Runs a transition of the session flow, saves it, then shows the new step.
  function act(transition) {
    let next;
    try {
      next = transition(app.doc, new Date());
    } catch (error) {
      showError(`Action impossible : ${error.message}`);
      return false;
    }
    if (!app.commit(next).ok) {
      showError(SAVE_ERROR);
      return false;
    }
    draw();
    return true;
  }

  function readCurrent() {
    try {
      return flow.getCurrent(app.doc);
    } catch {
      return undefined;
    }
  }

  // A rest that is over is never shown: the next set comes up by itself, whether the countdown
  // just reached zero or the app is reopened long after. Returns the instant the rest ended,
  // or null when there was nothing to move or the move could not be saved.
  function leaveFinishedRest(current) {
    if (current?.step.kind !== 'rest' || !isOver(current.restEndsAt, Date.now())) return null;
    try {
      if (app.commit(flow.skipRest(app.doc, { now: new Date() })).ok) return Date.parse(current.restEndsAt);
    } catch {
      // Falls through: the rest stays on screen with a button.
    }
    return null;
  }

  async function abandon() {
    const session = flow.getCurrent(app.doc)?.session;
    if (!session) return;
    const ok = await confirmDialog({
      title: 'Abandonner la séance ?',
      message:
        session.sets.length > 0
          ? 'Les séries déjà faites sont gardées dans l’historique.'
          : 'Aucune série faite : la séance sera simplement supprimée.',
      confirmLabel: 'Abandonner',
      cancelLabel: 'Continuer la séance',
      danger: true,
    });
    if (!ok || left) return;
    let next;
    try {
      next = flow.abandonSession(app.doc, { now: new Date() });
    } catch (error) {
      showError(`Action impossible : ${error.message}`);
      return;
    }
    if (!app.commit(next).ok) {
      showError(SAVE_ERROR);
      return;
    }
    app.navigate('home');
  }

  function finish(feeling, note) {
    let next;
    try {
      next = flow.finishSession(app.doc, { feeling, note, now: new Date() });
    } catch (error) {
      showError(`Action impossible : ${error.message}`);
      return;
    }
    if (!app.commit(next).ok) {
      showError(SAVE_ERROR);
      return;
    }
    app.navigate('home');
  }

  // Top line of the warmup, set and rest views: where we are, and the way out of the session.
  function topbar(current, label) {
    let quit = null;
    if (current.canFinishEarly) {
      quit = button('Terminer ici', () => act((doc, now) => flow.finishEarly(doc, { now })), 'small session-quit');
    } else if (current.session.status === 'in_progress') {
      quit = button('Abandonner la séance', abandon, 'small session-quit');
    }
    return h('div', { class: 'topbar session-top' }, h('p', { class: 'session-position' }, label), quit);
  }

  function draw({ guard = true } = {}) {
    if (left) return;
    // A guide opened during a rest must not hide that the rest is over.
    closeGuide();
    stopTicker();
    setAlert(false);
    restColor = false;
    const keyOf = (value) => (value ? `${value.session.id}:${value.index}` : 'broken');
    let current = readCurrent();
    let restEndedAt = null;
    let restStuck = false;
    if (current?.step.kind === 'rest' && isOver(current.restEndsAt, Date.now()) && !(local.key === keyOf(current) && local.restStuck)) {
      restEndedAt = leaveFinishedRest(current);
      if (restEndedAt === null) restStuck = true;
      else current = readCurrent();
    }
    if (current === null) {
      app.navigate('home');
      return;
    }
    const key = keyOf(current);
    const sameStep = local.key === key;
    if (!sameStep) local = { key };
    if (restStuck) local.restStuck = true;
    const scroll = sameStep ? window.scrollY : 0;
    errorLine = h('p', { class: 'status error', role: 'alert' });

    let view;
    if (!current) {
      view = { nodes: [h('h1', {}, 'Séance illisible'), h('p', {}, 'La séance en cours n’a pas pu être lue.'), h('div', { class: 'spacer' }), errorLine, h('div', { class: 'actions' }, button('Abandonner la séance', abandon, 'danger'), button('Retour à l’accueil', () => app.navigate('home'), 'primary'))] };
    } else {
      const ctx = { app, current, local, errorLine, act, finish, topbar, redraw, redrawSoon };
      view = VIEWS[current.step.kind](ctx);
    }
    root.replaceChildren(...view.nodes);
    if (restStuck) showError(SAVE_ERROR);
    // The sound of a view starts here, inside the tap that led to it. A view without sound stops
    // what was playing, except right after a rest ended by itself: its signal is still sounding.
    if (view.sound) app.sound.play(view.sound);
    else if (!view.keepSound && restEndedAt === null) app.sound.stop();
    if (guard) {
      drawnAt = performance.now();
      // The long guard is for a set that replaced a rest under the user's eyes.
      guardMs = restEndedAt !== null && shownKind === 'rest' ? AUTO_GUARD_MS : TAP_GUARD_MS;
    }
    const seenEnding = restEndedAt !== null && (shownKind === 'rest' || Date.now() - restEndedAt < REST_END_COLOR_MS);
    shownKind = current?.step.kind ?? null;
    window.scrollTo(0, scroll);
    restColor = seenEnding && !view.alert;
    if (view.alert || restColor) setAlert(true);
    if (view.tick) ticker = createTicker(view.tick, { intervalMs: 250 });
  }

  function redraw() {
    draw();
  }

  // Redraw requested from a tick: deferred so the ticker being created is stored first.
  // { guard: false } keeps taps alive when the buttons do not move (the hold going past its target).
  function redrawSoon(options) {
    const key = local.key;
    queueMicrotask(() => {
      if (!left && local.key === key) draw(options);
    });
  }

  draw();
  return root;
}

// --- Views. Each returns { nodes, tick?, alert?, sound?, keepSound? } ---

function warmupView(ctx) {
  const { current, act, topbar, errorLine } = ctx;
  return {
    nodes: [
      topbar(current, ''),
      h('h1', {}, 'Échauffement'),
      h('ul', { class: 'session-list' }, WARMUP_STEPS.map((line) => h('li', {}, line))),
      h('div', { class: 'spacer' }),
      errorLine,
      h('div', { class: 'actions' }, button('C’est fait', () => act((doc, now) => flow.completeWarmup(doc, { now })), 'primary')),
    ],
  };
}

function setView(ctx) {
  const { step } = ctx.current;
  if (isTimed(step.exercise)) return timedSetView(ctx);
  const value = prefillFor(step, ctx.app.doc.active.steps, ctx.app.state());
  let untouched = true;
  const count = stepper({ value, min: 0, max: 999, label: 'Reps faites', suffix: 'reps', onChange: () => (untouched = false) });
  let note = null;
  if (step.setKind === 'test' && ctx.current.session.type === 'test') {
    note = h('input', { type: 'text', class: 'session-text', autocomplete: 'off', enterkeyhint: 'done', maxlength: '200' });
  }
  return {
    nodes: [
      ...setHeader(ctx),
      ...setBrief(ctx),
      count.element,
      note ? h('label', { class: 'session-field' }, h('span', {}, 'Où ça a lâché ? (optionnel)'), note) : null,
      ...setContext(ctx),
      h('div', { class: 'spacer' }),
      ctx.errorLine,
      h('div', { class: 'actions' }, button('Valider', () => submitSet(ctx, count.getValue(), note ? note.value : null, { untouched }), 'primary')),
    ].filter(Boolean),
  };
}

function restView(ctx) {
  const { current, local, act, topbar, errorLine, redrawSoon } = ctx;
  const endsAt = current.restEndsAt;
  const skip = () => act((doc, now) => flow.skipRest(doc, { now }));
  const next = h('p', { class: 'session-next' }, nextSetLabel(current.nextSet));

  // Only reached when the automatic move to the next set could not be saved.
  if (local.restStuck) {
    return {
      alert: true,
      nodes: [
        topbar(current, ''),
        h('div', { class: 'session-rest' }, h('p', { class: 'session-rest-word' }, 'Repos terminé'), next),
        h('div', { class: 'spacer' }),
        errorLine,
        h('div', { class: 'actions' }, button('Série suivante', skip, 'primary')),
      ],
    };
  }

  const { soundOn } = ctx.app.doc;
  // Within reach here: a rest is when one notices that the signal has cut the music. Turned back
  // on, the redraw starts the track inside this tap.
  const soundToggle = button(soundOn ? 'Couper le son' : 'Remettre le son', () => act((doc) => ({ ...doc, soundOn: !soundOn })), 'link session-sound');
  const guide = current.nextSet ? button('Bien faire ce mouvement', () => openGuide(current.nextSet.exercise), 'link session-sound') : null;
  const undo = flow.canUndoSet(ctx.app.doc) ? button('Annuler la dernière série', () => act((doc, now) => flow.undoSet(doc, { now })), 'link session-sound') : null;
  const clock = h('p', { class: 'session-clock' });
  const update = (now) => {
    const left = remainingSeconds(endsAt, now);
    clock.textContent = formatClock(left);
    document.documentElement.classList.toggle('session-soon', left > 0 && left <= REST_SOON_SECONDS);
  };
  update(Date.now());

  return {
    // One track for the whole rest, with the end signal at its instant: it also plays with the
    // phone locked, and the lock screen shows it with the time left.
    sound: { key: `rest:${endsAt}`, cues: restEvents(endsAt), title: 'Repos', subtitle: nextSetLabel(current.nextSet) },
    nodes: [
      topbar(current, ''),
      h('div', { class: 'session-rest' }, h('p', { class: 'session-rest-word' }, 'Repos'), clock, next, guide, undo, soundToggle),
      h('div', { class: 'spacer' }),
      errorLine,
      h(
        'div',
        { class: 'actions' },
        button('Passer', skip),
        button('+30 s', () => act((doc, now) => flow.extendRest(doc, { seconds: 30, now })), 'session-wide'),
      ),
    ],
    tick() {
      const now = Date.now();
      ctx.app.sound.sync();
      if (isOver(endsAt, now)) redrawSoon();
      else update(now);
    },
  };
}

function testResults(ctx) {
  return recapCard(ctx, { editable: true, onlyTests: true });
}

function feelingView(ctx) {
  const { local, act, errorLine } = ctx;
  const go = button('Continuer', () => act((doc, now) => flow.setFeeling(doc, { feeling: local.feeling, now })), 'primary');
  go.disabled = !local.feeling;
  const grid = feelingGrid(local.feeling ?? null, (value) => {
    local.feeling = value;
    go.disabled = false;
  });
  return {
    nodes: [
      h('h1', {}, 'Tes résultats'),
      testResults(ctx),
      h('p', { class: 'small-text muted' }, 'Dernière chance de corriger : le test compte dès que tu continues.'),
      h('h2', {}, 'Ressenti sur 10'),
      grid,
      h('div', { class: 'spacer' }),
      h('div', { class: 'session-sticky' }, errorLine, h('div', { class: 'actions' }, go)),
    ],
  };
}

function volumeView(ctx) {
  const { current, act, errorLine } = ctx;
  const plannedSets = planVolumeBlock(current.session.sets);
  return {
    nodes: [
      h('h1', {}, 'Bloc volume (optionnel)'),
      h('p', {}, 'Ton test est enregistré. Si tu veux en faire plus : 2 séries par mouvement à la moitié de ton max.'),
      h('div', { class: 'card session-plan' }, volumePlanLines(plannedSets).map((line) => h('p', {}, line))),
      h('div', { class: 'spacer' }),
      errorLine,
      h(
        'div',
        { class: 'actions' },
        button('Terminer ici', () => act((doc, now) => flow.skipVolume(doc, { now }))),
        button('Faire le bloc volume', () => act((doc, now) => flow.startVolume(doc, { plannedSets, now })), 'primary'),
      ),
    ],
  };
}

function summaryView(ctx) {
  const { app, current, local, errorLine, finish } = ctx;
  const { session } = current;
  const isTest = session.type === 'test';
  if (!('feeling' in local)) local.feeling = isTest ? session.feeling : null;
  local.note ??= '';

  const grid = feelingGrid(local.feeling, (value) => {
    local.feeling = value;
  }, { optional: !isTest });
  const note = h('textarea', { class: 'session-text', rows: '3', maxlength: '1000' });
  note.value = local.note;
  note.addEventListener('input', () => {
    local.note = note.value;
  });

  const { before, after } = targetStates(app.doc.sessions, app.doc.settings, app.state(), session);
  const preview = targetPreview(before, after, sessionExercises(session));

  return {
    nodes: [
      h('h1', {}, 'Fin de séance'),
      recapCard(ctx, { editable: session.status === 'in_progress' }),
      h('h2', {}, 'Ressenti sur 10'),
      isTest ? null : h('p', { class: 'small-text muted' }, 'Optionnel.'),
      grid,
      h('label', { class: 'session-field' }, h('span', { class: 'session-field-title' }, 'Note (optionnelle)'), note),
      h('h2', {}, 'Tes prochaines cibles'),
      h(
        'div',
        { class: 'card session-plan' },
        session.type === 'floor' ? h('p', { class: 'small-text muted' }, 'Séance plancher : les cibles ne changent pas.') : null,
        preview.map((row) => h('p', {}, row.text)),
      ),
      h('div', { class: 'spacer' }),
      h('div', { class: 'session-sticky' }, errorLine, h('div', { class: 'actions' }, button('Enregistrer', () => finish(local.feeling ?? null, local.note), 'primary'))),
    ].filter(Boolean),
  };
}

const VIEWS = {
  warmup: warmupView,
  set: setView,
  rest: restView,
  feeling: feelingView,
  volume: volumeView,
  summary: summaryView,
};
