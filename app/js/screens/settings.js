import { eraseAll, exportData, importData, showResult } from '../data-actions.js';
import { exerciseName, ZONE_LABELS } from '../labels.js';
import { createDefaultSettings, DAYS, EXERCISE_IDS, EXERCISES, MAX_DAY_EXERCISES, ZONES } from '../schema.js';
import {
  documentWithSettings,
  GENERAL_SECTIONS,
  programExercises,
  progressionFields,
  shownValue,
  storedValue,
  withSlot,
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

// A part of the page, folded until it is needed. Its open state survives a redraw.
const opened = new Set();
function fold(title, ...children) {
  const el = h('details', { class: 'settings-fold', open: opened.has(title) }, h('summary', {}, title), h('div', { class: 'settings-group' }, ...children));
  el.addEventListener('toggle', () => (el.open ? opened.add(title) : opened.delete(title)));
  return el;
}

// The movements of sessions A, B and C, each slot being a list to choose from.
function programForm(app, save) {
  const root = h('div', { class: 'settings-group' });
  const picker = (day, index, current) => {
    const count = app.doc.settings.program[day].length;
    const select = h(
      'select',
      { class: 'settings-select', 'aria-label': current ? `Séance ${day}, mouvement ${index + 1}` : `Séance ${day}, ajouter un mouvement` },
      current ? null : h('option', { value: '' }, '+ Ajouter'),
      ZONES.map((zone) =>
        h(
          'optgroup',
          { label: ZONE_LABELS[zone] },
          EXERCISE_IDS.filter((id) => EXERCISES[id].zone === zone).map((id) => h('option', { value: id, selected: id === current }, exerciseName(id))),
        ),
      ),
      current && count > 1 ? h('option', { value: '' }, 'Retirer') : null,
    );
    select.addEventListener('change', () => {
      save(withSlot(app.doc.settings, day, index, select.value || null));
      draw();
    });
    return select;
  };
  const draw = () => {
    root.replaceChildren(
      ...DAYS.map((day) => {
        const ids = app.doc.settings.program[day];
        return h(
          'div',
          { class: 'card settings-card' },
          h('h3', {}, `Séance ${day}`),
          ids.map((id, index) => picker(day, index, id)),
          ids.length < MAX_DAY_EXERCISES ? picker(day, ids.length, null) : null,
        );
      }),
    );
  };
  draw();
  return root;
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

  return [
    fold(
      'Séries et repos',
      h('p', { class: 'muted small-text' }, 'Un changement compte à partir de ta prochaine séance. Les séances passées ne sont pas recalculées.'),
      button('Pourquoi ces réglages ?', () => app.navigate('method', { from: 'settings' }), 'link'),
      ...GENERAL_SECTIONS.flatMap((section) => [h('h3', {}, section.title), ...section.fields.map((f) => numberField(f, f.label))]),
    ),
    fold(
      'Progression par mouvement',
      h(
        'p',
        { class: 'muted small-text' },
        'Après une séance, la cible monte du changement si ta série max la dépasse d’au moins la marge. Si tu rates une série, elle baisse du changement.',
      ),
      ...programExercises(settings).map((id) =>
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
      message: 'Les séances A, B et C, les séries, les repos et la progression reprennent leur valeur de départ. Le son et tes séances ne bougent pas.',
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
      window.scrollTo(0, 0);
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

  // Most used first; what destroys something comes last.
  screen = h(
    'section',
    { class: 'screen settings' },
    h('div', { class: 'topbar' }, button('← Accueil', () => app.navigate('home'), 'small')),
    h('h1', {}, 'Réglages'),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Son'),
      h('label', { class: 'settings-switch-row' }, h('span', {}, 'Son pendant la séance'), soundSwitch),
      soundHelp,
      soundTest,
      soundStatus,
    ),
    h(
      'div',
      { class: 'settings-group' },
      h('h2', {}, 'Sauvegarde'),
      count,
      h('p', { class: 'muted small-text' }, 'L’export est ta seule sauvegarde : range le fichier dans Fichiers ou iCloud.'),
      status,
      details,
      h('div', { class: 'actions' }, button('Exporter mes données', run(exportData), 'primary'), button('Importer une sauvegarde', run(importData))),
    ),
    fold(
      'Mes séances A, B et C',
      h('p', { class: 'muted small-text' }, 'Touche un mouvement pour le remplacer. Choisir un mouvement déjà présent échange leurs places. Un nouveau mouvement commence par une série max.'),
      programForm(app, save),
    ),
    ...engineForm(app, save),
    fold(
      'Refaire un test',
      h('p', { class: 'muted small-text' }, 'Mêmes cinq mouvements que le premier test. Tes nouveaux max deviennent la base de leurs cibles.'),
      active ? h('p', { class: 'small-text settings-blocked' }, 'Une séance est en cours : termine-la d’abord.') : null,
      retest,
    ),
    fold('Remettre à zéro', button('Rétablir les réglages par défaut', reset), button('Tout effacer', run(eraseAll), 'danger')),
    h('p', { class: 'version', 'data-version': true }, app.versionLabel()),
    toast.el,
  );
  if (params.result) showResult(status, details, params.result);
  if (params.notice) toast.show('ok', params.notice);
  return screen;
}
