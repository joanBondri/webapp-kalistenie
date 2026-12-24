// The strict way to do a movement, over any screen.

import { GUIDES, STRICT_RULES } from '../guide-content.js';
import { EXERCISE_LABELS, exerciseName, isTimed } from '../labels.js';
import { button, h } from '../ui.js';

let shown = null;

export function closeGuide() {
  shown?.close();
}

function list(title, items, kind = '') {
  return [h('h3', {}, title), h('ul', { class: `guide-list ${kind}`.trim() }, items.map((item) => h('li', {}, item)))];
}

export function openGuide(exercise) {
  closeGuide();
  const { setup, move, faults, cue } = GUIDES[exercise];
  const dialog = h(
    'dialog',
    { class: 'confirm guide' },
    h('h2', { tabindex: '-1', autofocus: true }, exerciseName(exercise)),
    list('Position de départ', setup),
    h('h3', {}, 'Le mouvement'),
    h('ol', { class: 'guide-list' }, move.map((item) => h('li', {}, item))),
    list(isTimed(exercise) ? 'Le temps compte si' : 'La rep compte si', EXERCISE_LABELS[exercise].criteria, 'yes'),
    list(isTimed(exercise) ? 'Ne compte pas' : 'Rep à ne pas compter', faults, 'no'),
    h('p', { class: 'guide-cue' }, h('strong', {}, 'Repère : '), cue),
    list('Règles strictes', STRICT_RULES),
    h('div', { class: 'guide-close' }, button('Compris', () => dialog.close(), 'primary')),
  );
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (shown === dialog) shown = null;
  });
  shown = dialog;
  document.body.append(dialog);
  dialog.showModal();
  dialog.scrollTop = 0;
}

// The « ? » next to the name of a movement.
export function guideButton(exercise) {
  const el = button('?', () => openGuide(exercise), 'guide-button');
  el.setAttribute('aria-label', `Bien faire : ${exerciseName(exercise)}`);
  return el;
}
