// What the home screen shows, as plain data and text. No DOM, no clock: `now` is passed in.

import { currentMax } from './engine.js';
import { formatAmount, exerciseName } from './labels.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// Non-breaking space: keeps "1 min 30" or "3 jours" on one line.
const NBSP = '\u00a0';

// Calendar days between two dates, in local time (so 23:50 then 00:10 is one day apart).
function daysBetween(earlier, later) {
  const startOfDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((startOfDay(later) - startOfDay(earlier)) / DAY_MS);
}

// "aujourd’hui", "hier", "il y a 3 jours" (non-breaking space before "jours"). A date in the future counts as today.
export function relativeDay(iso, now) {
  const days = daysBetween(new Date(iso), now);
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'hier';
  return `il y a ${days}${NBSP}jours`;
}

// The most recent session that was carried through (status done), or null.
export function lastDoneSession(sessions) {
  let last = null;
  for (const session of sessions) {
    if (session.status !== 'done') continue;
    if (last === null || Date.parse(session.startedAt) >= Date.parse(last.startedAt)) last = session;
  }
  return last;
}

const BACKUP_DAYS = 30;
const SESSIONS_BEFORE_BACKUP = 3;

// A line when the backup, the only copy of the data, is missing or old; null otherwise.
export function backupReminder(doc, now) {
  if (doc.lastExportAt === null) return doc.sessions.length >= SESSIONS_BEFORE_BACKUP ? 'Tes données ne sont pas sauvegardées' : null;
  const days = daysBetween(new Date(doc.lastExportAt), now);
  return days > BACKUP_DAYS ? `Dernière sauvegarde il y a ${days}${NBSP}jours` : null;
}

// "1 min 30", "2 min", "45 s", with non-breaking spaces.
export function formatRest(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest}${NBSP}s`;
  if (rest === 0) return `${minutes}${NBSP}min`;
  return `${minutes}${NBSP}min${NBSP}${String(rest).padStart(2, '0')}`;
}

// One line on the shape of a normal session, e.g. "3 tours, le dernier en série max · repos 1 min 30".
export function sessionShape(settings) {
  const count = settings.setsPerExercise;
  const rounds = count === 1 ? '1 tour en série max' : `${count} tours, le dernier en série max`;
  const rest = settings.restSeconds === 0 ? 'sans repos' : `repos${NBSP}${formatRest(settings.restSeconds)}`;
  return `${rounds} · ${rest}`;
}

// One row per movement of a session of the programme, in order: target and current max. A movement
// never done yet has neither.
export function nextSessionRows(state, settings, day) {
  return settings.program[day].map((id) => ({
    exercise: id,
    name: exerciseName(id),
    target: state[id] ? formatAmount(id, state[id].currentTarget) : 'à fixer',
    max: state[id] ? formatAmount(id, currentMax(state[id])) : '—',
  }));
}

// Where the active session stands, from session.getCurrent(): "Série 4 sur 15", "Repos avant la série 5 sur 15"…
export function activeProgress(current) {
  const { step, setNumber, setCount } = current;
  switch (step.kind) {
    case 'warmup':
      return 'Échauffement';
    case 'set':
      return `Série ${setNumber} sur ${setCount}`;
    case 'rest':
      return `Repos avant la série ${setNumber + 1} sur ${setCount}`;
    case 'feeling':
      return 'Tests finis, ressenti à donner';
    case 'volume':
      return 'Tests finis, volume en option';
    case 'summary':
      return 'Bilan à enregistrer';
    default:
      return '';
  }
}
