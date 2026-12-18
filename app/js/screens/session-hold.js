// Timed set (a hold measured in seconds): start view, get-ready countdown, hold chrono, entry.
// The phone lies on the ground during the hold: nothing needs a tap until « Stop ».
// The chrono lives in memory only; every time is a difference of Date.now() values.

import { exerciseName, formatAmount } from '../labels.js';
import { HOLD_BEEP_LATE_MS, dueBeeps, heldSeconds, holdEvents, holdPhase, prefillFor } from '../session-view.js';
import { button, h, stepper } from '../ui.js';
import { setBrief, setHeader, submitSet } from './session-parts.js';

export function timedSetView(ctx) {
  ctx.local.hold ??= { phase: 'start' };
  if (ctx.local.hold.phase === 'running') return runningView(ctx);
  if (ctx.local.hold.phase === 'entry') return entryView(ctx);
  return startView(ctx);
}

// Seconds to reach (work) or to beat (amrap); null for a test.
function targetOf(ctx) {
  const { step } = ctx.current;
  if (step.setKind === 'test') return null;
  return prefillFor(step, ctx.app.doc.active.steps, ctx.app.state());
}

function startChrono(ctx) {
  const now = Date.now();
  ctx.local.hold = { phase: 'running', readyStartedAt: now, lastSeen: now };
  ctx.redraw();
}

function toEntry(ctx, value) {
  const target = targetOf(ctx);
  ctx.local.hold = { phase: 'entry', value, reached: target !== null && target > 0 && value >= target };
}

function startView(ctx) {
  const { step } = ctx.current;
  const target = targetOf(ctx);
  const secondary =
    step.setKind === 'work'
      ? button(`Valider ${formatAmount(step.exercise, target)} sans chrono`, () => submitSet(ctx, target))
      : button('Saisir à la main', () => {
          ctx.local.hold = { phase: 'entry', value: prefillFor(step, ctx.app.doc.active.steps, ctx.app.state()), reached: false };
          ctx.redraw();
        });
  return {
    nodes: [
      ...setHeader(ctx),
      ...setBrief(ctx),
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
    toEntry(ctx, status.seconds);
    return entryView(ctx);
  }

  const name = h('p', { class: 'session-hold-name' }, exerciseName(step.exercise));
  const digits = h('p', { class: 'session-huge' });
  const tick = () => {
    const now = Date.now();
    const beeps = dueBeeps(holdEvents(timing), hold.lastSeen, now, HOLD_BEEP_LATE_MS);
    hold.lastSeen = now;
    for (const kind of beeps) ctx.app.sound.beep(kind);
    const next = holdPhase({ ...timing, now });
    if (next.phase === 'done') {
      toEntry(ctx, next.seconds);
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
  else if (step.setKind === 'amrap') lead = status.targetReached ? `Cible battue : ${formatAmount(step.exercise, target)}` : `À battre : ${formatAmount(step.exercise, target)}`;
  else lead = 'Tiens le plus longtemps possible';
  return {
    tick,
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
  const count = stepper({ value: hold.value, min: 0, max: 999, label: 'Secondes tenues', suffix: 's' });
  return {
    alert: hold.reached,
    nodes: [
      ...setHeader(ctx),
      h('p', { class: 'session-target' }, hold.reached ? 'Cible atteinte !' : 'Temps tenu'),
      h('p', { class: 'small-text muted' }, 'Ajuste si besoin : le temps de revenir au téléphone compte aussi.'),
      count.element,
      h('div', { class: 'spacer' }),
      ctx.errorLine,
      h(
        'div',
        { class: 'actions' },
        button('Recommencer le chrono', () => startChrono(ctx)),
        button('Valider', () => submitSet(ctx, count.getValue()), 'primary'),
      ),
    ],
  };
}
