// The next session as a date, and as an event for a calendar. Pure functions: no DOM, no clock.
// A web app cannot write to the calendar: it hands over an event, and the user adds it.

const DAY_MS = 24 * 60 * 60 * 1000;
const REST_DAYS = 2; // one day off between two sessions, about three sessions a week
const DEFAULT_TIME = '18:00';
const EVENT_MINUTES = 45;
const ALARM_MINUTES = 30;

const pad = (n) => String(n).padStart(2, '0');

// Local "2026-12-26" and "18:00", as date and time inputs want them.
export function dateInputValue(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export function timeInputValue(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Local date and time from the two inputs, or null when one is empty or invalid.
export function fromInputs(day, time) {
  const date = new Date(`${day}T${time}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

// When the next session is: { date, planned }. `planned` is the user's own date, kept until its day
// is over or a session has been done since it was chosen; otherwise a suggestion, two days after the
// last session and never in the past.
export function nextSessionDate(doc, last, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const { plan } = doc;
  if (plan && Date.parse(plan.at) >= today.getTime() && !(last && Date.parse(last.startedAt) > Date.parse(plan.chosenAt))) {
    return { date: new Date(plan.at), planned: true };
  }
  const time = plan ? timeInputValue(new Date(plan.at)) : DEFAULT_TIME;
  let day = today;
  if (last) {
    const from = new Date(last.startedAt);
    const next = new Date(from.getFullYear(), from.getMonth(), from.getDate() + REST_DAYS);
    if (next > today) day = next;
  }
  return { date: fromInputs(dateInputValue(day), time), planned: false };
}

export function sessionEvent({ day, movements, date }) {
  return { title: `Calisthénie : séance ${day}`, details: movements.join('\n'), start: date, end: new Date(date.getTime() + EVENT_MINUTES * 60000) };
}

// 20261226T170000Z
function utcStamp(date) {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function escapeText(text) {
  return text.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
}

// Lines longer than 75 bytes continue on the next one, after a space (RFC 5545). Cut by character,
// so that an accent is never split.
function fold(line) {
  const encoder = new TextEncoder();
  const out = [];
  let current = '';
  for (const char of line) {
    if (encoder.encode(current + char).length > 74) {
      out.push(current);
      current = ' ';
    }
    current += char;
  }
  out.push(current);
  return out.join('\r\n');
}

export function buildIcs(event, now) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Calisthenie//FR',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${now.getTime()}@calisthenie`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(event.start)}`,
    `DTEND:${utcStamp(event.end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(event.details)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(event.title)}`,
    `TRIGGER:-PT${ALARM_MINUTES}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export function googleCalendarUrl(event) {
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    details: event.details,
    dates: `${utcStamp(event.start)}/${utcStamp(event.end)}`,
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}
