// Small DOM helpers shared by the screens.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

export function button(label, onclick, variant = '') {
  return h('button', { type: 'button', class: `button ${variant}`.trim(), onclick }, label);
}

// Big − / value / + control. The value is a numeric text field, so tapping it opens the keypad.
// The buttons move by `step`; a typed value can be any whole number between min and max.
// Returns { element, getValue(), setValue(n) }; onChange fires on every user change.
export function stepper({ value, min = 0, max = 999, step = 1, label, suffix = '', onChange = () => {} }) {
  const clamp = (n) => Math.min(max, Math.max(min, Math.round(n)));
  let current = clamp(value);

  const input = h('input', {
    class: 'stepper-value',
    type: 'text',
    inputmode: 'numeric',
    pattern: '[0-9]*',
    autocomplete: 'off',
    enterkeyhint: 'done',
    'aria-label': label,
  });
  const show = () => {
    input.value = String(current);
  };
  const change = (next) => {
    current = clamp(next);
    show();
    onChange(current);
  };

  // iOS ignores select() during the focus event itself.
  input.addEventListener('focus', () => setTimeout(() => input.setSelectionRange(0, input.value.length), 0));
  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '');
    if (digits !== input.value) input.value = digits;
    if (digits === '') return;
    current = clamp(Number(digits));
    onChange(current);
  });
  input.addEventListener('blur', show);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
  show();

  const element = h(
    'div',
    { class: 'stepper' },
    h('button', { type: 'button', class: 'button stepper-button', 'aria-label': 'Moins', onclick: () => change(current - step) }, '−'),
    h('div', { class: 'stepper-field' }, input, suffix ? h('span', { class: 'stepper-suffix' }, suffix) : null),
    h('button', { type: 'button', class: 'button stepper-button', 'aria-label': 'Plus', onclick: () => change(current + step) }, '+'),
  );
  return {
    element,
    getValue: () => current,
    setValue(next) {
      current = clamp(next);
      show();
    },
  };
}

// In-page confirmation. Resolves to true only when the user taps the confirm button.
// The answer is given as soon as a button is tapped; the dialog's own close event (Escape key)
// only counts as a refusal, so nothing waits on the browser drawing its next frame.
export function confirmDialog({ title, message, confirmLabel, cancelLabel = 'Annuler', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (answer) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(answer);
    };
    const dialog = h(
      'dialog',
      { class: 'confirm' },
      h('h2', {}, title),
      h('p', {}, message),
      h(
        'div',
        { class: 'actions' },
        button(confirmLabel, () => settle(true), danger ? 'danger filled' : 'primary'),
        button(cancelLabel, () => settle(false)),
      ),
    );
    dialog.addEventListener('close', () => settle(false));
    document.body.append(dialog);
    dialog.showModal();
  });
}

const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export function formatDate(iso) {
  return DATE_FORMAT.format(new Date(iso));
}

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

// "ven. 18 déc."
export function formatShortDate(iso) {
  return SHORT_DATE_FORMAT.format(new Date(iso));
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}
