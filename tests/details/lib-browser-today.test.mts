import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserToday } from '../../dist/toolkit/lib/details/system/browser-today.js';

test('today is the day in UTC, whatever the hour of the machine', (context) => {
  const zone = process.env.TZ;
  // fourteen hours ahead of UTC: its day is not the day of UTC, even on a machine set to UTC
  process.env.TZ = 'Pacific/Kiritimati';
  context.after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  context.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T23:59:59.999Z') });
  assert.equal(new Date().getDate(), 1);
  assert.equal(new BrowserToday().today(), '2026-12-31');
  context.mock.timers.setTime(Date.parse('2027-01-01T00:00:00.000Z'));
  assert.equal(new BrowserToday().today(), '2027-01-01');
});
