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

// In-page confirmation. Resolves to true only when the user taps the confirm button.
export function confirmDialog({ title, message, confirmLabel, cancelLabel = 'Annuler', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const dialog = h(
      'dialog',
      { class: 'confirm' },
      h('h2', {}, title),
      h('p', {}, message),
      h(
        'div',
        { class: 'actions' },
        button(
          confirmLabel,
          () => {
            answer = true;
            dialog.close();
          },
          danger ? 'danger filled' : 'primary',
        ),
        button(cancelLabel, () => dialog.close()),
      ),
    );
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(answer);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export function formatDate(iso) {
  return DATE_FORMAT.format(new Date(iso));
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}
