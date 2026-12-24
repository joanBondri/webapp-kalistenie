// Pieces shared by several session views: set header and brief, set entry, recap, feeling buttons.

import { EXERCISE_LABELS, exerciseName, exerciseShortName, formatAmount, isTimed } from '../labels.js';
import * as flow from '../session.js';
import { amrapGoal, lastResult, nextSetLabel, positionLabel, recapGroups, recapLine } from '../session-view.js';
import { guideButton } from './guide.js';
import { button, confirmDialog, formatShortDate, h, stepper } from '../ui.js';

// Records a set, after a confirmation when the value is 0 (a stray tap never records an untouched 0).
// `untouched`: the value is the one the screen proposed. On a max set that is only the target, so
// it is confirmed: recorded by habit, it would stop the target from ever going up.
export async function submitSet(ctx, reps, failNote = null, { untouched = false } = {}) {
  const { step } = ctx.current;
  if (untouched && reps > 0 && step.setKind === 'amrap') {
    const ok = await confirmDialog({
      title: `Seulement ${formatAmount(step.exercise, reps)} ?`,
      message: 'C’est ta cible, pas forcément ton max. Si tu as fait plus, corrige avec + avant de valider.',
      confirmLabel: `Oui, ${formatAmount(step.exercise, reps)}`,
      cancelLabel: 'Corriger',
    });
    if (!ok) return;
  }
  if (reps === 0) {
    const ok = await confirmDialog({
      title: 'Enregistrer 0 ?',
      message: isTimed(ctx.current.step.exercise) ? 'Tu valides une tenue de 0 s.' : 'Tu valides une série à 0 rep.',
      confirmLabel: 'Enregistrer 0',
      cancelLabel: 'Annuler',
    });
    if (!ok) return;
  }
  ctx.act((doc, now) => flow.completeSet(doc, { reps, failNote, now }));
}

// What the set is about: the target, the number to beat, or the test rules.
export function setBrief(ctx) {
  const { step } = ctx.current;
  const timed = isTimed(step.exercise);
  if (step.setKind === 'work') return [h('p', { class: 'session-target' }, `Cible : ${formatAmount(step.exercise, step.targetReps)}`)];
  if (step.setKind === 'amrap') {
    const { target, goal, nextTarget, reachable } = amrapGoal(step, ctx.app.doc.active.steps, ctx.app.state(), ctx.current.session);
    return [
      h('p', { class: 'session-lead' }, timed ? 'Tenue max : tiens le plus longtemps possible' : 'Série max : autant de reps propres que possible'),
      h('p', { class: 'session-target' }, `Objectif : ${formatAmount(step.exercise, goal)}`),
      reachable ? h('p', { class: 'small-text muted' }, `À partir de ${goal}, ta cible passe de ${target} à ${nextTarget}.`) : null,
    ];
  }
  const measuring = ctx.current.session.type !== 'test';
  return [
    measuring ? h('p', { class: 'session-lead' }, 'Nouveau mouvement : fais ton max, il fixe ta cible.') : null,
    h('ul', { class: 'session-list criteria' }, EXERCISE_LABELS[step.exercise].criteria.map((line) => h('li', {}, line))),
    measuring ? null : h('p', { class: 'session-lead' }, timed ? 'Une seule tentative, tenue propre uniquement' : 'Une seule tentative, reps propres uniquement'),
  ];
}

// Under the entry: what was done last time, what comes next, and the way back from a mistake.
export function setContext(ctx) {
  const { app, current, act } = ctx;
  const last = lastResult(app.doc.sessions, current.step.exercise, current.session.id);
  return [
    last ? h('p', { class: 'session-context' }, h('strong', {}, 'Dernière fois : '), `${last.line} (${formatShortDate(last.startedAt)})`) : null,
    h('p', { class: 'session-context' }, nextSetLabel(current.nextSet)),
    flow.canUndoSet(app.doc) ? button('Annuler la dernière série', () => act((doc, now) => flow.undoSet(doc, { now })), 'link') : null,
  ];
}

export function setHeader(ctx) {
  const { current, topbar } = ctx;
  const { steps, cursor } = ctx.app.doc.active;
  return [topbar(current, positionLabel(steps, cursor, current.session.type)), h('div', { class: 'session-title' }, h('h1', { class: 'session-name' }, exerciseName(current.step.exercise)), guideButton(current.step.exercise))];
}

function valueText(exercise, entry, withUnit) {
  const amount = withUnit ? formatAmount(exercise, entry.reps) : isTimed(exercise) ? `${entry.reps} s` : String(entry.reps);
  return entry.kind === 'amrap' || (entry.kind === 'test' && !withUnit) ? `${amount} max` : amount;
}

// The sets of the session by movement. When editable, each value is a button that opens a
// small editor; OK saves the correction at once (the preview of the next targets follows).
export function recapCard(ctx, { editable, onlyTests = false }) {
  const { current, local, act } = ctx;
  const groups = recapGroups(current.session).filter((group) => !onlyTests || group.title === 'Tests');
  const card = h('div', { class: 'card session-recap' });
  // Several values per movement: the name goes above them, so the values keep one line.
  const stacked = groups.some((group) => group.rows.some((row) => row.entries.length > 1));
  for (const group of groups) {
    if (group.title && !onlyTests && groups.length > 1) card.append(h('h3', {}, group.title));
    for (const row of group.rows) {
      if (!editable) {
        card.append(h('p', { class: 'recap-line' }, recapLine(row)));
        continue;
      }
      const values = row.entries.map((entry) => {
        const chip = button(valueText(row.exercise, entry, onlyTests), () => {
          local.editing = entry.index;
          ctx.redraw();
        }, 'small recap-value');
        chip.setAttribute('aria-label', `Corriger ${exerciseName(row.exercise)} : ${valueText(row.exercise, entry, true)}`);
        if (local.editing === entry.index) chip.classList.add('selected');
        return chip;
      });
      card.append(h('div', { class: stacked ? 'recap-row stacked' : 'recap-row' }, h('span', { class: 'recap-name' }, exerciseShortName(row.exercise)), h('div', { class: 'recap-values' }, values)));
      const editing = row.entries.find((entry) => entry.index === local.editing);
      if (editing) {
        const fix = stepper({ value: editing.reps, min: 0, max: 999, label: 'Valeur corrigée', suffix: isTimed(row.exercise) ? 's' : '' });
        card.append(
          h(
            'div',
            { class: 'recap-editor' },
            fix.element,
            h(
              'div',
              { class: 'recap-editor-actions' },
              button('Annuler', () => {
                local.editing = null;
                ctx.redraw();
              }),
              button('OK', () => {
                local.editing = null;
                const reps = fix.getValue();
                act((doc) => flow.correctSet(doc, { index: editing.index, reps }));
              }, 'primary'),
            ),
          ),
        );
      }
    }
  }
  if (editable && local.editing == null) card.append(h('p', { class: 'small-text muted' }, 'Touche une valeur pour la corriger.'));
  return card;
}

// Ten buttons 1 to 10; a tap selects. When optional, tapping the selected one clears it.
export function feelingGrid(selected, onChange, { optional = false } = {}) {
  let value = selected;
  const buttons = [];
  const paint = () => {
    for (const [i, b] of buttons.entries()) {
      const on = value === i + 1;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };
  for (let n = 1; n <= 10; n += 1) {
    buttons.push(
      button(String(n), () => {
        value = optional && value === n ? null : n;
        paint();
        onChange(value);
      }, 'feeling-button'),
    );
  }
  paint();
  return h('div', { class: 'feeling-grid', role: 'group', 'aria-label': 'Ressenti sur 10' }, buttons);
}
