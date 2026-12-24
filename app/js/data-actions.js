// Export, import and erase, shared by the settings screen and the data error screen.
// Each action resolves to { tone, message, details } for the screen to display,
// or null when the user backed out.

import { buildExport, exportFileName, parseImport } from './backup.js';
import { saveTextFile, pickTextFile } from './files.js';
import { confirmDialog, formatDate, plural } from './ui.js';

const MAX_DETAILS = 5;

function sessionsLabel(count) {
  return count === 0 ? 'aucune séance' : plural(count, 'séance');
}

export async function exportData(app) {
  const now = new Date();
  // With unreadable data there is no document to export: hand over the raw text instead.
  const text = app.doc ? buildExport(app.doc, now) : app.loadError?.raw;
  if (!text) return { tone: 'error', message: 'Il n’y a rien à exporter.' };
  const fileName = app.doc ? exportFileName(now) : exportFileName(now).replace('.json', '-brut.json');
  try {
    const outcome = await saveTextFile(text, fileName);
    if (outcome === 'cancelled') return null;
    if (app.doc) app.commit({ ...app.doc, lastExportAt: now.toISOString() });
    return {
      tone: 'ok',
      message: outcome === 'shared' ? `Sauvegarde ${fileName} transmise.` : `Sauvegarde ${fileName} téléchargée.`,
    };
  } catch {
    return { tone: 'error', message: 'L’export a échoué. Tes données n’ont pas bougé.' };
  }
}

export async function importData(app) {
  let text;
  try {
    text = await pickTextFile();
  } catch {
    return { tone: 'error', message: 'Impossible de lire ce fichier. Rien n’a été modifié.' };
  }
  if (text === null) return null;

  const parsed = parseImport(text);
  if (!parsed.ok) {
    return { tone: 'error', message: parsed.message, details: parsed.errors.slice(0, MAX_DETAILS) };
  }

  const { summary } = parsed;
  const incoming =
    summary.sessionCount === 0
      ? 'Cette sauvegarde ne contient aucune séance.'
      : `Cette sauvegarde contient ${sessionsLabel(summary.sessionCount)}, du ${formatDate(summary.firstSessionAt)} au ${formatDate(summary.lastSessionAt)}.`;
  const current = app.doc
    ? `Elle remplacera les données actuelles (${sessionsLabel(app.doc.sessions.length)}).`
    : 'Elle remplacera les données actuelles, qui sont illisibles.';
  const confirmed = await confirmDialog({
    title: 'Remplacer mes données ?',
    message: `${incoming} ${current}`,
    confirmLabel: 'Remplacer',
    danger: true,
  });
  if (!confirmed) return null;

  const saved = app.commit(parsed.doc);
  if (!saved.ok) {
    return { tone: 'error', message: 'L’enregistrement a échoué. Les données précédentes sont conservées.' };
  }
  return { tone: 'ok', message: `Sauvegarde importée : ${sessionsLabel(summary.sessionCount)}.` };
}

export async function eraseAll(app) {
  const confirmed = await confirmDialog({
    title: 'Tout effacer ?',
    message: 'Toutes les séances et tous les réglages seront supprimés de ce téléphone. Sans export, c’est définitif.',
    confirmLabel: 'Tout effacer',
    danger: true,
  });
  if (!confirmed) return null;
  const erased = app.erase();
  if (!erased.ok) return { tone: 'error', message: 'L’effacement a échoué.' };
  return { tone: 'ok', message: 'Tout est effacé.' };
}

// Shows an action result in a screen's status area.
export function showResult(statusEl, detailsEl, result) {
  statusEl.className = `status ${result?.tone ?? ''}`.trim();
  statusEl.textContent = result?.message ?? '';
  const items = (result?.details ?? []).map((detail) => {
    const item = document.createElement('li');
    item.textContent = detail;
    return item;
  });
  detailsEl.replaceChildren(...items);
  detailsEl.hidden = items.length === 0;
}
