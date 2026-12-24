import test from 'node:test';
import assert from 'node:assert/strict';

import { buildIcs, dateInputValue, fromInputs, googleCalendarUrl, nextSessionDate, sessionEvent } from '../app/js/calendar.js';
import { createEmptyDocument, validateDocument } from '../app/js/schema.js';
import { makeSession } from './helpers.js';

const local = (day, hour = 10, minute = 0) => new Date(2026, 11, day, hour, minute);
const doc = (plan = null) => ({ ...createEmptyDocument(), plan });
const last = (day) => makeSession({ startedAt: local(day).toISOString() });

test('the suggestion is two days after the last session, never in the past', () => {
  assert.deepEqual(nextSessionDate(doc(), last(24), local(24)), { date: local(26, 18), planned: false });
  assert.deepEqual(nextSessionDate(doc(), last(24), local(25)), { date: local(26, 18), planned: false });
  assert.deepEqual(nextSessionDate(doc(), last(10), local(24)), { date: local(24, 18), planned: false });
  assert.deepEqual(nextSessionDate(doc(), null, local(24)), { date: local(24, 18), planned: false });
  assert.equal(dateInputValue(nextSessionDate(doc(), last(30), local(30)).date), '2027-01-01', 'across the year');
});

test('a chosen date holds until its day is over or a session is done, and its time is reused', () => {
  const plan = { at: local(27, 7, 30).toISOString(), chosenAt: local(24, 12).toISOString() };
  assert.deepEqual(nextSessionDate(doc(plan), last(24), local(25)), { date: local(27, 7, 30), planned: true });
  assert.equal(nextSessionDate(doc(plan), last(24), local(27, 22)).planned, true, 'late, but still that day');
  assert.deepEqual(nextSessionDate(doc(plan), last(24), local(28)), { date: local(28, 7, 30), planned: false });
  assert.deepEqual(nextSessionDate(doc(plan), last(25), local(25)), { date: local(27, 7, 30), planned: false });
});

test('the plan is stored, optional, and checked', () => {
  const plan = { at: local(27).toISOString(), chosenAt: local(24).toISOString() };
  assert.deepEqual(validateDocument(doc(plan)).doc.plan, plan);
  const { plan: none, ...without } = doc();
  assert.equal(none, null);
  assert.equal(validateDocument(without).doc.plan, null);
  assert.equal(validateDocument(doc({ at: 'demain', chosenAt: plan.chosenAt })).ok, false);
  assert.equal(validateDocument(doc('demain')).ok, false);
});

test('empty inputs give no date', () => {
  assert.equal(fromInputs('', '18:00'), null);
  assert.equal(fromInputs('2026-12-26', ''), null);
  assert.deepEqual(fromInputs('2026-12-26', '18:00'), local(26, 18));
});

const event = sessionEvent({
  day: 'B',
  movements: ['Tractions paumes vers toi, à fixer', 'Pompes : 15 reps', 'Rowing barre basse ; pieds surélevés'],
  date: new Date('2026-12-26T17:00:00.000Z'),
});

test('the calendar file is well formed: CRLF, short lines, escaped text, UTC times', () => {
  const ics = buildIcs(event, new Date('2026-12-24T13:00:00.000Z'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /DTSTART:20261226T170000Z\r\nDTEND:20261226T174500Z/);
  assert.match(unfolded, /SUMMARY:Calisthénie : séance B\r\n/);
  assert.match(unfolded, /vers toi\\, à fixer\\nPompes : 15 reps\\nRowing barre basse \\; pieds surélevés\r\n/);
});

test('the Google link carries the same event', () => {
  const url = new URL(googleCalendarUrl(event));
  assert.equal(url.hostname, 'calendar.google.com');
  assert.equal(url.searchParams.get('dates'), '20261226T170000Z/20261226T174500Z');
  assert.equal(url.searchParams.get('text'), 'Calisthénie : séance B');
});
