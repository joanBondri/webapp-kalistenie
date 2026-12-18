// Export and import of the full backup file. Pure functions: no storage, no DOM.

import { APP_ID, readDocument } from './schema.js';

export function buildExport(doc, now = new Date()) {
  return JSON.stringify({ ...doc, app: APP_ID, exportedAt: now.toISOString() }, null, 2);
}

export function exportFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `calisthenie-${day}.json`;
}

// Validates a backup file before anything is overwritten.
// Returns { ok: true, doc, summary } or { ok: false, message, errors }.
export function parseImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: 'Ce fichier n’est pas un JSON lisible.', errors: [] };
  }
  if (parsed === null || typeof parsed !== 'object' || parsed.app !== APP_ID) {
    return { ok: false, message: 'Ce fichier n’est pas une sauvegarde de cette appli.', errors: [] };
  }
  const result = readDocument(parsed);
  if (!result.ok) {
    const message =
      result.code === 'newer'
        ? 'Cette sauvegarde vient d’une version plus récente de l’appli. Recharge l’appli pour la mettre à jour, puis réessaie.'
        : 'Cette sauvegarde est invalide. Rien n’a été modifié.';
    return { ok: false, message, errors: result.errors };
  }
  return { ok: true, doc: result.doc, summary: summarize(result.doc, parsed.exportedAt) };
}

export function summarize(doc, exportedAt = null) {
  const dates = doc.sessions.map((session) => session.startedAt).sort();
  return {
    sessionCount: doc.sessions.length,
    firstSessionAt: dates[0] ?? null,
    lastSessionAt: dates[dates.length - 1] ?? null,
    exportedAt: typeof exportedAt === 'string' && !Number.isNaN(Date.parse(exportedAt)) ? exportedAt : null,
  };
}
