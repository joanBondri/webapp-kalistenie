// Timed set (a hold measured in seconds): start view, get-ready countdown, hold chrono, entry.
// The phone lies on the ground during the hold: nothing needs a tap until « Stop ».
// The chrono lives in memory only; every time is a difference of Date.now() values.

import { exerciseName, formatAmount } from '../labels.js';
import { amrapGoal, heldSeconds, holdEvents, holdPhase, prefillFor } from '../session-view.js';
import { button, h, stepper } from '../ui.js';
import { setBrief, setContext, setHeader, submitSet } from './session-parts.js';

export function timedSetView(ctx) {
  ctx.local.hold ??= { phase: 'start' };
  if (ctx.local.hold.phase === 'running') return runningView(ctx);
  if (ctx.local.hold.phase === 'entry') return entryView(ctx);
  return startView(ctx);
}

// Seconds to reach: the target, or on a max set what makes the target go up; null for a test.
function targetOf(ctx) {
  const { step } = ctx.current;
  if (step.setKind === 'test') return null;
  if (step.setKind === 'amrap') return amrapGoal(step, ctx.app.doc.active.steps, ctx.app.state(), ctx.current.session).goal;
  return prefillFor(step, ctx.app.doc.active.steps, ctx.app.state());
}

function startChrono(ctx) {
  const now = Date.now();
  ctx.local.hold = { phase: 'running', readyStartedAt: now };
  ctx.redraw();
}

// byItself: the chrono stopped on its own at the target, whose signal is sounding right now.
function toEntry(ctx, value, { byItself = false } = {}) {
  const target = targetOf(ctx);
  ctx.local.hold = { phase: 'entry', value, reached: target !== null && target > 0 && value >= target, byItself };
}

// Second line of the lock-screen card during a hold.
function holdSubtitle(step, target) {
  if (step.setKind === 'work') return `Cible : ${formatAmount(step.exercise, target)}`;
  if (step.setKind === 'amrap') return `Objectif : ${formatAmount(step.exercise, target)}`;
  return 'Test : tiens le plus longtemps possible';
}

function startView(ctx) {
  const { step } = ctx.current;
  const target = targetOf(ctx);
  const secondary =
    step.setKind === 'work'
      ? button(`Valider ${formatAmount(step.exercise, target)} sans chrono`, () => submitSet(ctx, target))
      : button('Saisir à la main', () => {
          ctx.local.hold = { phase: 'entry', value: prefillFor(step, ctx.app.doc.active.steps, ctx.app.state()), reached: false, byItself: false, proposed: true };
          ctx.redraw();
        });
  return {
    nodes: [
      ...setHeader(ctx),
      ...setBrief(ctx).filter(Boolean),
      ...setContext(ctx).filter(Boolean),
      h('div', { class: 'spacer' }),
      ctx.errorLine,
      h('div', { class: 'actions' }, secondary, button('Démarrer le chrono', () => startChrono(ctx), 'primary')),
    ],
  };
}

function runningView(ctx) {
  const { step } = ctx.current;
  const { local } = ctx;
  const hold = local.hold;
  const target = targetOf(ctx);
  const timing = { readyStartedAt: hold.readyStartedAt, setKind: step.setKind, targetSeconds: target };
  const status = holdPhase({ ...timing, now: Date.now() });
  if (status.phase === 'done') {
    toEntry(ctx, status.seconds, { byItself: true });
    return entryView(ctx);
  }
  // Ticks, go and target in one track, started by the tap on « Démarrer le chrono ».
  const sound = { key: `hold:${hold.readyStartedAt}`, cues: holdEvents(timing), title: exerciseName(step.exercise), subtitle: holdSubtitle(step, target) };

  const name = h('p', { class: 'session-hold-name' }, exerciseName(step.exercise));
  const digits = h('p', { class: 'session-huge' });
  const tick = () => {
    const now = Date.now();
    ctx.app.sound.sync();
    const next = holdPhase({ ...timing, now });
    if (next.phase === 'done') {
      toEntry(ctx, next.seconds, { byItself: true });
      ctx.redrawSoon();
    } else if (next.phase !== status.phase) {
      ctx.redrawSoon();
    } else if (next.targetReached !== status.targetReached) {
      // Only the colour and the wording change: « Stop » stays where it is and must keep answering.
      ctx.redrawSoon({ guard: false });
    } else {
      digits.textContent = String(next.phase === 'ready' ? next.countdown : next.elapsed);
    }
  };
  digits.textContent = String(status.phase === 'ready' ? status.countdown : status.elapsed);

  if (status.phase === 'ready') {
    return {
      tick,
      sound,
      nodes: [
        name,
        h('p', { class: 'session-hold-lead' }, 'Mets-toi en place'),
        digits,
        h('div', { class: 'spacer' }),
        h(
          'div',
          { class: 'actions' },
          button('Annuler', () => {
            local.hold = { phase: 'start' };
            ctx.redraw();
          }),
        ),
      ],
    };
  }

  let lead;
  if (step.setKind === 'work') lead = `Cible : ${formatAmount(step.exercise, target)}`;
  else if (step.setKind === 'amrap') lead = status.targetReached ? `Objectif atteint : ${formatAmount(step.exercise, target)}` : `Objectif : ${formatAmount(step.exercise, target)}`;
  else lead = 'Tiens le plus longtemps possible';
  return {
    tick,
    sound,
    alert: status.targetReached,
    nodes: [
      name,
      h('p', { class: 'session-hold-lead' }, lead),
      h('div', { class: 'session-huge-wrap' }, digits, h('span', { class: 'session-huge-unit' }, 's')),
      h('div', { class: 'spacer' }),
      button('Stop', () => {
        toEntry(ctx, heldSeconds(hold.readyStartedAt, Date.now()));
        ctx.redraw();
      }, 'primary session-stop'),
    ],
  };
}

function entryView(ctx) {
  const hold = ctx.local.hold;
  let untouched = hold.proposed === true;
  const count = stepper({ value: hold.value, min: 0, max: 999, label: 'Secondes tenues', suffix: 's', onChange: () => (untouched = false) });
  return {
    alert: hold.reached,
    keepSound: hold.byItself,
    nodes: [
      ...setHeader(ctx),
      h('p', { class: 'session-target' }, hold.reached ? (ctx.current.step.setKind === 'amrap' ? 'Objectif atteint !' : 'Cible atteinte !') : 'Temps tenu'),
      h('p', { class: 'small-text muted' }, 'Ajuste si besoin : le temps de revenir au téléphone compte aussi.'),
      count.element,
      h('div', { class: 'spacer' }),
      ctx.errorLine,
      h(
        'div',
        { class: 'actions' },
        button('Recommencer le chrono', () => startChrono(ctx)),
        button('Valider', () => submitSet(ctx, count.getValue(), null, { untouched }), 'primary'),
      ),
    ],
  };
}
