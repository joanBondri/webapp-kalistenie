import { eraseAll, exportData, importData, showResult } from '../data-actions.js';
import { exerciseName } from '../labels.js';
import { createDefaultSettings, EXERCISE_IDS } from '../schema.js';
import {
  documentWithSettings,
  GENERAL_SECTIONS,
  moveExercise,
  progressionFields,
  shownValue,
  storedValue,
  withOrder,
  withShownValue,
} from '../settings-form.js';
import { button, confirmDialog, h, plural, stepper } from '../ui.js';

const TOAST_MS = 2500;
const SOUND_HELP = {
  true: 'Trois notes à la fin d’un repos, au volume des médias, même en mode silencieux ou téléphone verrouillé. Le signal met ta musique en pause : coupe le son pour l’écouter pendant la séance.',
  false: 'Ta musique continue pendant la séance. La fin d’un repos et le chrono du gainage ne se voient qu’à l’écran : laisse l’appli ouverte.',
};

function countLabel(doc) {
  const count = doc.sessions.length;
  return count === 0 ? 'Aucune séance enregistrée.' : `${plural(count, 'séance')} ${count > 1 ? 'enregistrées' : 'enregistrée'}.`;
}

// Confirmation shown at the top of the viewport, over the form: nothing moves under the thumb,
// and the thumb, working lower down, does not hide it.
function createToast() {
  const el = h('p', { class: 'status settings-toast', role: 'status', hidden: true });
  let timer = null;
  const show = (tone, message) => {
    clearTimeout(timer);
    el.className = `status settings-toast ${tone}`;
    el.textContent = message;
    el.hidden = false;
    // An error stays until the next change, so it cannot be missed.
    if (tone === 'ok') timer = setTimeout(() => (el.hidden = true), TOAST_MS);
  };
  return { el, show };
}

// Builds the form. `save(next)` stores new settings and says whether it worked.
function engineForm(app, save) {
  const settings = app.doc.settings;

  const numberField = (f, label, a11yLabel = label) => {
    const control = stepper({
      value: shownValue(settings, f),
      min: f.min,
      max: f.max,
      step: f.step,
      label: a11yLabel,
      suffix: f.suffix,
      onChange(shown) {
        const current = app.doc.settings;
        const next = withShownValue(current, f, shown);
        // At a bound the buttons fire with an unchanged value: nothing to store.
        if (storedValue(next, f) === storedValue(current, f)) return;
        if (!save(next)) control.setValue(shownValue(app.doc.settings, f));
      },
    });
    return h(
      'div',
      { class: 'settings-field' },
      h('p', { class: 'settings-label' }, label),
      f.help ? h('p', { class: 'muted small-text' }, f.help) : null,
      control.element,
    );
  };

  const orderList = h('ol', { class: 'settings-order' });
  const drawOrder = (focus = null) => {
    const order = app.doc.settings.exerciseOrder;
    orderList.replaceChildren(
      ...order.map((id, index) => {
        const move = (delta) => () => {
          const next = withOrder(app.doc.settings, moveExercise(app.doc.settings.exerciseOrder, index, delta));
          if (save(next)) drawOrder({ id, delta });
        };
        const name = exerciseName(id);
        const up = h(
          'button',
          { type: 'button', class: 'button settings-move', 'aria-label': `Monter ${name}`, disabled: index === 0, onclick: move(-1) },
          '↑',
        );
        const down = h(
          'button',
          {
            type: 'button',
            class: 'button settings-move',
            'aria-label': `Descendre ${name}`,
            disabled: index === order.length - 1,
            onclick: move(1),
          },
          '↓',
        );
        // Keep the focus on the moved movement, so that it can be moved again.
        if (focus?.id === id) queueMicrotask(() => (focus.delta < 0 && !up.disabled ? up : down.disabled ? up : down).focus());
        return h(
          'li',
          { class: 'settings-order-item' },
          h('span', { class: 'settings-order-rank' }, `${index + 1}.`),
          h('span', { class: 'settings-order-name' }, name),
          up,
          down,
        );
      }),
    );
  };
  drawOrder();

  return [
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Paramètres'),
      h('p', { class: 'muted small-text' }, 'Un changement compte à partir de ta prochaine séance. Les séances passées ne sont pas recalculées.'),
      button('Pourquoi ces réglages ?', () => app.navigate('method', { from: 'settings' }), 'link'),
    ),
    ...GENERAL_SECTIONS.map((section) =>
      h('div', { class: 'settings-group' }, h('h2', {}, section.title), ...section.fields.map((f) => numberField(f, f.label))),
    ),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Ordre des mouvements'),
      h('p', { class: 'muted small-text' }, 'Dans chaque tour, les mouvements s’enchaînent dans cet ordre.'),
      orderList,
    ),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Progression'),
      h(
        'p',
        { class: 'muted small-text' },
        'Après une séance, la cible monte du changement si ta série max la dépasse d’au moins la marge. Si tu rates une série, elle baisse du changement.',
      ),
      ...EXERCISE_IDS.map((id) =>
        h(
          'div',
          { class: 'card settings-card' },
          h('h3', {}, exerciseName(id)),
          ...progressionFields(id).map((f) => numberField(f, f.label, f.a11yLabel)),
        ),
      ),
    ),
  ];
}

export function render(app, params = {}) {
  const toast = createToast();
  const count = h('p', {}, countLabel(app.doc));
  const status = h('p', { class: 'status', role: 'status' });
  const details = h('ul', { class: 'details', hidden: true });
  let screen;

  // Draws the screen again from the stored document, keeping the scroll position and a message.
  const redraw = (redrawParams) => {
    screen.replaceWith(render(app, redrawParams));
  };

  const save = (next) => {
    const built = documentWithSettings(app.doc, next);
    if (!built.ok) {
      toast.show('error', `Réglage refusé : ${built.errors[0]}`);
      return false;
    }
    if (!app.commit(built.doc).ok) {
      toast.show('error', 'L’enregistrement a échoué. Le réglage n’a pas changé.');
      return false;
    }
    toast.show('ok', 'Réglage enregistré');
    return true;
  };

  const reset = async () => {
    const confirmed = await confirmDialog({
      title: 'Rétablir les réglages par défaut ?',
      message: 'Les paramètres, l’ordre et la progression reprennent leur valeur de départ. Le son et tes séances ne bougent pas.',
      confirmLabel: 'Rétablir',
    });
    if (!confirmed) return;
    if (save(createDefaultSettings())) redraw({ notice: 'Réglages par défaut rétablis' });
  };

  const run = (action) => async () => {
    showResult(status, details, null);
    const before = app.doc;
    const result = await action(app);
    // An import or an erase replaces the settings: draw the form again with the new values.
    if (app.doc !== before) {
      redraw({ result });
      return;
    }
    count.textContent = countLabel(app.doc);
    showResult(status, details, result);
  };

  const active = app.doc.active !== null;
  const retest = button('Refaire un test', () => app.navigate('session', { start: 'test' }));
  retest.disabled = active;

  const soundOn = app.doc.soundOn;
  const soundSwitch = h('input', { type: 'checkbox', role: 'switch', class: 'settings-switch', checked: soundOn });
  soundSwitch.addEventListener('change', () => {
    const on = soundSwitch.checked;
    if (!app.commit({ ...app.doc, soundOn: on }).ok) {
      soundSwitch.checked = !on;
      toast.show('error', 'L’enregistrement a échoué. Le réglage n’a pas changé.');
      return;
    }
    soundTest.disabled = !on;
    soundHelp.textContent = SOUND_HELP[on];
    soundTests += 1; // a test still waiting for its answer has nothing left to say
    soundStatus.textContent = '';
    toast.show('ok', on ? 'Son activé' : 'Son coupé');
  });
  const soundHelp = h('p', { class: 'muted small-text' }, SOUND_HELP[soundOn]);

  // The end-of-rest signal, three times over a few seconds: long enough to set the volume with
  // the phone's buttons while it plays. The line under the button says what the phone answered,
  // as a sound that is refused or too quiet looks the same from here.
  const soundStatus = h('p', { class: 'status', role: 'status' });
  let soundTests = 0;
  const testSound = () => {
    const now = Date.now();
    soundTests += 1;
    const request = soundTests;
    soundStatus.textContent = '';
    const cues = [300, 2300, 4300].map((delay) => ({ at: now + delay, kind: 'rest-end' }));
    app.sound.play({ key: `test:${now}`, cues, title: 'Test du son', subtitle: 'Signal de fin de repos' }).then((refusal) => {
      if (request !== soundTests) return;
      soundStatus.className = refusal === null ? 'status ok' : 'status error';
      soundStatus.textContent =
        refusal === null ? 'Signal lancé. Rien entendu ? Monte le volume pendant qu’il joue.' : `Le téléphone a refusé de jouer le son (${refusal}).`;
    });
  };

  const soundTest = button('Tester le son', testSound);
  soundTest.disabled = !soundOn;

  // Most used first: the backup, then the re-test, then the engine settings that are rarely touched.
  screen = h(
    'section',
    { class: 'screen settings' },
    h('div', { class: 'topbar' }, button('← Accueil', () => app.navigate('home'), 'small')),
    h('h1', {}, 'Réglages'),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Sauvegarde'),
      count,
      h('p', { class: 'muted small-text' }, 'L’export est ta seule sauvegarde : range le fichier dans Fichiers ou iCloud.'),
      status,
      details,
      h(
        'div',
        { class: 'actions' },
        button('Exporter mes données', run(exportData), 'primary'),
        button('Importer une sauvegarde', run(importData)),
        button('Tout effacer', run(eraseAll), 'danger'),
      ),
    ),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Refaire un test'),
      h('p', { class: 'muted small-text' }, 'Mêmes étapes que le premier test. Tes nouveaux max deviennent la base des cibles.'),
      active ? h('p', { class: 'small-text settings-blocked' }, 'Une séance est en cours : termine-la d’abord.') : null,
      h('div', { class: 'actions' }, retest),
    ),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Signal sonore'),
      h('label', { class: 'settings-switch-row' }, h('span', {}, 'Son pendant la séance'), soundSwitch),
      soundHelp,
      h('div', { class: 'actions' }, soundTest),
      soundStatus,
    ),
    ...engineForm(app, save),
    h('div', { class: 'actions' }, button('Rétablir les réglages par défaut', reset)),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
    toast.el,
  );
  if (params.result) showResult(status, details, params.result);
  if (params.notice) toast.show('ok', params.notice);
  return screen;
}
