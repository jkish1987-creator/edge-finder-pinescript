#!/usr/bin/env node
/* Test run for the Ship or Hold decision function.

   Run it with:   node tests/run-tests.js

   It loads the logic straight out of ship-or-hold.html, so it tests the code that ships,
   not a copy. Forecast fixtures in tests/fixtures are real api.weather.gov responses saved
   on the date in manifest.json. Where a test needs an exact temperature (49 against 50,
   and so on) it takes one of those real responses and overwrites only the temperature
   numbers, which the test name says ("set to"). Tests named "real forecast" use the saved
   responses untouched.

   Writes the results to TEST-RESULTS.md and exits with code 1 if anything fails. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'ship-or-hold.html'), 'utf8');
function block(id) {
  const m = new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>').exec(html);
  if (!m) throw new Error('script block not found: ' + id);
  return m[1];
}
const ctx = { console };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(block('logic'), ctx);
vm.runInContext(block('zipdata') + '\nglobalThis.ZIP_PACKED = ZIP_PACKED;', ctx);
const S = ctx.ShipOrHold;
const TABLE = S.decodeZipTable(ctx.ZIP_PACKED);

/* ---------- fixtures ---------- */
const FIX = path.join(__dirname, 'fixtures');
const manifest = JSON.parse(fs.readFileSync(path.join(FIX, 'manifest.json'), 'utf8'));
const TODAY = '2026-11-28';       /* the day these fixtures were saved. The dates below are pinned to it. */
function readJson(name) { return JSON.parse(fs.readFileSync(path.join(FIX, name), 'utf8')); }
function real(zip) { return readJson('forecast-' + zip + '.json'); }
function placeOf(zip) {
  const file = path.join(FIX, 'points-' + zip + '.json');
  if (!fs.existsSync(file)) return '';
  const p = JSON.parse(fs.readFileSync(file, 'utf8')).properties.relativeLocation.properties;
  return p.city + ', ' + p.state;
}
function spot(zip) { return Object.assign({}, S.lookupZip(TABLE, zip), { place: placeOf(zip) }); }
function clone(x) { return JSON.parse(JSON.stringify(x)); }
/* A real response with every night set to `low` and every day set to `high` (low + 15 if not given). */
function flat(zip, low, high) {
  const f = clone(real(zip));
  for (const p of f.properties.periods) p.temperature = p.isDaytime ? (high == null ? low + 15 : high) : low;
  return f;
}
function nightOf(p) { return S.fromDayNum(S.toDayNum(p.endTime) - 1); }
function setNights(f, map) { for (const p of f.properties.periods) if (!p.isDaytime && nightOf(p) in map) p.temperature = map[nightOf(p)]; return f; }
function setDays(f, map) { for (const p of f.properties.periods) if (p.isDaytime && p.startTime.slice(0, 10) in map) p.temperature = map[p.startTime.slice(0, 10)]; return f; }
function shiftDate(text, days) { return S.fromDayNum(S.toDayNum(text) + days) + text.slice(10); }
/* The same response moved forward in time, to test dates the saved forecasts do not reach. */
function shifted(f, days) {
  const g = clone(f);
  for (const p of g.properties.periods) { p.startTime = shiftDate(p.startTime, days); p.endTime = shiftDate(p.endTime, days); }
  return g;
}
function cut(f, count) { const g = clone(f); g.properties.periods = g.properties.periods.slice(0, count); return g; }

const ORIGIN = '13617';
const NEAR = '23219';     /* Richmond, VA: about zone 4 from Canton */
const FAR = '60601';      /* Chicago, IL: about zone 5 */
const MON = '2026-11-30', TUE = '2026-12-01', WED = '2026-12-02';

function order(over) {
  const o = Object.assign({ dest: NEAR, ship: MON, value: 45, risk: false, today: TODAY, origin: ORIGIN }, over || {});
  return {
    today: o.today, shipDate: o.ship, value: o.value, acceptsRisk: o.risk,
    origin: Object.assign(spot(o.origin), o.originExtra || {}), dest: Object.assign(spot(o.dest), o.destExtra || {})
  };
}
/* Both ends at the same low: the usual shape of a threshold test. */
function both(dest, low, high, over) {
  return S.decide(order(Object.assign({ dest: dest }, over || {})), flat(ORIGIN, low, high), flat(dest, low, high), null);
}

/* ---------- tiny test harness ---------- */
const results = [];
let group = '';
const allText = [];
function collect(r) {
  if (!r || typeof r !== 'object') return;
  [r.title, r.head, r.head2, r.sub, r.tag, r.shipLine, r.trip, r.packing, r.reminder, r.short].forEach(t => t && allText.push(t));
  (r.why || []).forEach(t => allText.push(t));
  (r.notes || []).forEach(t => allText.push(t));
  (r.next || []).forEach(t => allText.push(t));
  (r.warnings || []).forEach(w => { allText.push(w.title); allText.push(w.text); });
  if (r.moved) allText.push(r.moved.text);
}
function test(name, fn) {
  const entry = { group, name, ok: true, saw: '', error: '' };
  try {
    const saw = fn();
    entry.saw = saw == null ? '' : String(saw);
  } catch (e) {
    entry.ok = false;
    entry.error = e.message;
  }
  results.push(entry);
  console.log((entry.ok ? 'PASS  ' : 'FAIL  ') + group + ' / ' + name + (entry.ok ? '' : '\n        ' + entry.error));
}
function eq(actual, expected, what) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error((what || 'value') + ': expected ' + b + ' but got ' + a);
}
function ok(cond, what) { if (!cond) throw new Error(what || 'condition was false'); }
function has(text, part, what) { if (String(text).indexOf(part) === -1) throw new Error((what || 'text') + ' should contain "' + part + '" but was "' + text + '"'); }
function sum(r) {
  collect(r);
  let s = r.title;
  if (r.coldest) s += ' (' + r.coldest.temp + '°F ' + r.coldest.part + ', ' + r.coldest.end + ')';
  return s;
}
function expectVerdict(r, verdict, extras) {
  eq(r.verdict, verdict, 'verdict');
  if (extras) Object.keys(extras).forEach(k => eq(r[k], extras[k], k));
  return sum(r);
}

/* ================= The tests ================= */

group = 'Setup';
test('ZIP table decodes from the page: 33,791 ZIPs', () => { eq(TABLE.count, 33791, 'count'); return TABLE.count + ' ZIPs'; });
test('fixtures are real responses with 14 periods each, starting on the day the tests are pinned to', () => {
  ['13617', '32801', '55401', '90012', '23219', '60601'].forEach(z => {
    eq(real(z).properties.periods.length, 14, z);
    eq(S.fromDayNum(S.readForecast(real(z)).firstNight), TODAY, z + ' first night');
  });
  return 'saved ' + manifest.savedAt;
});
test('distances give the zones the tests rely on', () => {
  const zoneOf = z => S.decide(order({ dest: z }), flat(ORIGIN, 60), flat(ORIGIN, 60), null).zone;
  eq([zoneOf(NEAR), zoneOf(FAR), zoneOf('32801'), zoneOf('55401'), zoneOf('90012')], [4, 5, 6, 5, 8], 'zones');
  return 'Richmond 4, Chicago 5, Orlando 6, Minneapolis 5, Los Angeles 8';
});

group = 'Threshold 50 (Ground, no extras)';
test('both ends set to 50: Ground Advantage, no extras', () => expectVerdict(both(NEAR, 50), 'GROUND', { insulation: false, heatPack: false, service: 'ground', tone: 'go' }));
test('both ends set to 49: Ground Advantage with insulation (about zone 4)', () => expectVerdict(both(NEAR, 49), 'GROUND', { insulation: true, heatPack: false, service: 'ground' }));
test('only one end at 49 still counts: origin 49, buyer 70', () => {
  const r = S.decide(order(), flat(ORIGIN, 49), flat(NEAR, 70), null);
  eq(r.coldest.end, 'origin', 'which end');
  return expectVerdict(r, 'GROUND', { insulation: true });
});

group = 'Threshold 40 (Ground with insulation)';
test('both ends set to 40, about zone 4: Ground Advantage with insulation', () => expectVerdict(both(NEAR, 40), 'GROUND', { insulation: true, heatPack: false }));
test('both ends set to 39, about zone 4: Ground is out, Priority Mail with a heat pack', () => expectVerdict(both(NEAR, 39), 'PRIORITY', { insulation: true, heatPack: true, tone: 'heat', upgraded: false }));

group = 'Zone 4 against zone 5';
test('lows set to 45, about zone 4 (Richmond): Ground Advantage with insulation', () => { const r = both(NEAR, 45); eq(r.zone, 4, 'zone'); return expectVerdict(r, 'GROUND', { insulation: true }); });
test('lows set to 45, about zone 5 (Chicago): Ground is out, Priority Mail with a heat pack', () => {
  const r = both(FAR, 45);
  eq(r.zone, 5, 'zone');
  has(r.notes.join(' '), 'only goes out to about zone 4', 'why not Ground');
  return expectVerdict(r, 'PRIORITY', { heatPack: true });
});
test('zone edges: 50, 150, 300, 600, 1,000, 1,400 and 1,800 miles', () => {
  const b = S.DEFAULTS.zoneMiles;
  eq([0, 50, 50.1, 150, 150.1, 300, 300.1, 600, 600.1, 1000, 1000.1, 1400, 1400.1, 1800, 1800.1, 5000].map(m => S.zoneForMiles(m, b)),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8], 'zones');
  return '600 miles is zone 4, 600.1 is zone 5';
});

group = 'Threshold 50 (Priority Mail heat pack)';
test('Ground trip hits 35 late, Priority trip set to 50: Priority Mail with insulation, no heat pack', () => {
  const late = { '2026-12-03': 35, '2026-12-04': 35 };
  const r = S.decide(order({ dest: FAR }), setNights(flat(ORIGIN, 50), late), setNights(flat(FAR, 50), late), null);
  eq(r.groundColdest.temp, 35, 'Ground low');
  eq(r.priorityColdest.temp, 50, 'Priority low');
  return expectVerdict(r, 'PRIORITY', { insulation: true, heatPack: false, tone: 'pri' });
});
test('Ground trip hits 35 late, Priority trip set to 49: Priority Mail with a heat pack', () => {
  const late = { '2026-12-03': 35, '2026-12-04': 35 };
  const r = S.decide(order({ dest: FAR }), setNights(flat(ORIGIN, 49), late), setNights(flat(FAR, 49), late), null);
  eq(r.priorityColdest.temp, 49, 'Priority low');
  return expectVerdict(r, 'PRIORITY', { insulation: true, heatPack: true });
});

group = 'Threshold 32 (hold)';
test('both ends set to 32: Priority Mail with a heat pack', () => expectVerdict(both(NEAR, 32), 'PRIORITY', { heatPack: true, buyerRisk: false }));
test('both ends set to 31: Hold', () => {
  const r = both(NEAR, 31);
  has(r.reminder, 'ship-by date', 'reminder');
  has(r.notes.join(' '), 'If the buyer accepts winter risk', 'risk hint');
  return expectVerdict(r, 'HOLD', { heatPack: false, service: null, tone: 'hold' });
});
test('set to 31 with buyer accepts winter risk: ships at buyer\'s risk', () => {
  const r = both(NEAR, 31, null, { risk: true });
  eq(r.tag, "At buyer's risk", 'tag');
  return expectVerdict(r, 'PRIORITY', { heatPack: true, buyerRisk: true });
});

group = 'Threshold 20 (buyer accepts winter risk)';
test('set to 20 with buyer accepts winter risk: Priority Mail with a heat pack, at buyer\'s risk', () => expectVerdict(both(NEAR, 20, null, { risk: true }), 'PRIORITY', { heatPack: true, buyerRisk: true }));
test('set to 19 with buyer accepts winter risk: Hold', () => {
  const r = both(NEAR, 19, null, { risk: true });
  has(r.why.join(' '), 'even when the buyer accepts winter risk', 'why');
  return expectVerdict(r, 'HOLD', { buyerRisk: false });
});
test('set to 20 without the checkbox: Hold, with a note that it could ship at buyer\'s risk', () => {
  const r = both(NEAR, 20);
  has(r.notes.join(' '), 'If the buyer accepts winter risk', 'note');
  return expectVerdict(r, 'HOLD');
});
test('set to 19 without the checkbox: Hold, and no such note', () => {
  const r = both(NEAR, 19);
  ok(r.notes.join(' ').indexOf('If the buyer accepts winter risk') === -1, 'note should be absent');
  return expectVerdict(r, 'HOLD');
});

group = 'Order value $60';
test('$59.99, warm forecast: stays Ground Advantage', () => expectVerdict(both(NEAR, 55, null, { value: 59.99 }), 'GROUND', { upgraded: false, service: 'ground' }));
test('$60.00, warm forecast: Priority Mail, same extras (none)', () => {
  const r = both(NEAR, 55, null, { value: 60 });
  has(r.notes.join(' '), '$60 or more', 'note');
  return expectVerdict(r, 'PRIORITY', { upgraded: true, service: 'priority', insulation: false, heatPack: false, tone: 'pri' });
});
test('$60.00, lows set to 45, about zone 4: Priority Mail with insulation (same extras)', () => expectVerdict(both(NEAR, 45, null, { value: 60 }), 'PRIORITY', { upgraded: true, insulation: true, heatPack: false }));
test('$500 order, lows set to 25: still a Hold', () => expectVerdict(both(NEAR, 25, null, { value: 500 }), 'HOLD', { upgraded: false }));
test('no order value entered: Ground verdict stands, with a note', () => {
  const r = both(NEAR, 55, null, { value: null });
  has(r.notes.join(' '), 'No order value was entered', 'note');
  return expectVerdict(r, 'GROUND');
});

group = 'Each day of the week';
const week = [
  ['2026-11-29', 'Sunday', '2026-11-30', true], ['2026-11-30', 'Monday', '2026-11-30', false],
  ['2026-12-01', 'Tuesday', '2026-12-01', false], ['2026-12-02', 'Wednesday', '2026-12-02', false],
  ['2026-12-03', 'Thursday', '2026-12-07', true], ['2026-12-04', 'Friday', '2026-12-07', true],
  ['2026-12-05', 'Saturday', '2026-12-07', true]
];
week.forEach(([picked, name, expected, moved]) => {
  test(name + ' ' + picked + (moved ? ' moves to ' + expected : ' stays'), () => {
    const r = both(NEAR, 60, null, { ship: picked });
    collect(r);
    eq(r.shipDate, expected, 'ship date');
    eq(!!r.moved, moved, 'moved');
    if (moved) has(r.moved.text, 'not one of your ship days', 'reason');
    return r.shipLine + (r.moved ? ' / ' + r.moved.text : '');
  });
});
test('a date that has already passed moves to the next ship day', () => {
  const r = both(NEAR, 60, null, { ship: '2026-11-27' });
  collect(r);
  eq(r.shipDate, '2026-11-30', 'ship date');
  has(r.moved.text, 'already passed', 'reason');
  return r.moved.text;
});
test('with ship days set to Monday through Friday, Thursday stays', () => {
  const r = S.decide(order({ ship: '2026-12-03', today: '2026-12-01' }), flat(ORIGIN, 60), flat(NEAR, 60), { shipDays: [1, 2, 3, 4, 5] });
  collect(r);
  eq(r.shipDate, '2026-12-03', 'ship date');
  eq(r.moved, null, 'moved');
  return r.shipLine;
});

group = 'Holidays';
test('holiday list matches the list USPS publishes for late 2026 and all of 2027', () => {
  const usps = {
    '2026-11-11': 'Veterans Day', '2026-11-26': 'Thanksgiving Day', '2026-12-25': 'Christmas Day',
    '2027-01-01': "New Year's Day", '2027-01-18': 'Martin Luther King Jr. Day', '2027-02-15': 'Presidents Day',
    '2027-05-31': 'Memorial Day', '2027-06-19': 'Juneteenth', '2027-07-05': 'Independence Day', '2027-09-06': 'Labor Day',
    '2027-10-11': 'Columbus Day', '2027-11-11': 'Veterans Day', '2027-11-25': 'Thanksgiving Day', '2027-12-25': 'Christmas Day'
  };
  const found = {};
  for (let n = S.toDayNum('2026-11-01'); n <= S.toDayNum('2027-12-31'); n++) { const h = S.holidayName(n); if (h) found[S.fromDayNum(n)] = h; }
  eq(found, usps, 'holidays');
  return Object.keys(found).length + ' holidays, including Sat Jun 19, Mon Jul 5 and Sat Dec 25, 2027';
});
test('Friday Jun 18 and Friday Dec 24, 2027 are normal days (USPS says so)', () => {
  eq([S.holidayName(S.toDayNum('2027-06-18')), S.holidayName(S.toDayNum('2027-12-24'))], [null, null], 'holiday names');
  return 'both are delivery days';
});
test('shipping on a holiday (Mon Jan 18, 2027, Martin Luther King Jr. Day) moves to Tuesday', () => {
  const days = S.toDayNum('2027-01-16') - S.toDayNum(TODAY);
  const r = S.decide(order({ ship: '2027-01-18', today: '2027-01-16' }), shifted(flat(ORIGIN, 60), days), shifted(flat(NEAR, 60), days), null);
  collect(r);
  eq(r.shipDate, '2027-01-19', 'ship date');
  has(r.moved.text, 'postal holiday (Martin Luther King Jr. Day)', 'reason');
  return r.moved.text;
});
test('transit skips Christmas and Sunday: ship Wed Dec 23, 2026, about zone 4', () => {
  const days = S.toDayNum('2026-12-21') - S.toDayNum(TODAY);
  const r = S.decide(order({ ship: '2026-12-23', today: '2026-12-21' }), shifted(flat(ORIGIN, 60), days), shifted(flat(NEAR, 60), days), null);
  collect(r);
  eq(r.ground, { days: 3, deliver: '2026-12-28', lastDay: '2026-12-29' }, 'Ground trip');
  eq(r.priority, { days: 2, deliver: '2026-12-26', lastDay: '2026-12-28' }, 'Priority trip');
  return 'Ground arrives Mon Dec 28 (Thu, Sat, Mon), Priority arrives Sat Dec 26 (Thu, Sat)';
});
test('counting delivery days around Thanksgiving 2026 and a Sunday', () => {
  eq(S.fromDayNum(S.addDeliveryDays(S.toDayNum('2026-11-25'), 2)), '2026-11-28', 'Wed Nov 25 plus 2');
  eq(S.fromDayNum(S.addDeliveryDays(S.toDayNum('2026-11-28'), 1)), '2026-11-30', 'Sat Nov 28 plus 1');
  return 'Wed Nov 25 plus 2 days is Sat Nov 28; Sat plus 1 is Mon';
});

group = 'Transit days by zone';
test('Ground Advantage and Priority Mail days for zones 1 to 8', () => {
  const g = [], p = [];
  for (let z = 1; z <= 8; z++) { g.push(S.DEFAULTS.groundDays[z - 1]); p.push(S.DEFAULTS.priorityDays[z - 1]); }
  eq(g, [2, 2, 3, 3, 4, 4, 5, 5], 'Ground');
  eq(p, [2, 2, 2, 2, 2, 3, 3, 3], 'Priority');
  return 'Ground 2,2,3,3,4,4,5,5 and Priority 2,2,2,2,2,3,3,3';
});
test('Monday ship, about zone 5: Ground arrives Friday, Priority arrives Wednesday, each plus one spare day', () => {
  const r = both(FAR, 60);
  collect(r);
  eq(r.ground, { days: 4, deliver: '2026-12-04', lastDay: '2026-12-05' }, 'Ground trip');
  eq(r.priority, { days: 2, deliver: '2026-12-02', lastDay: '2026-12-03' }, 'Priority trip');
  return r.trip;
});
test('a Saturday estimate plus the spare day runs to Monday (Wed ship, about zone 4, Ground)', () => {
  const r = both(NEAR, 60, null, { ship: WED });
  collect(r);
  eq(r.ground, { days: 3, deliver: '2026-12-05', lastDay: '2026-12-07' }, 'Ground trip');
  return 'arrives Sat Dec 5, or Mon Dec 7 if late';
});

group = 'Forecast that stops short';
test('real forecast, ship date beyond its reach (Mon Dec 7): Too early to tell, with a date to check again', () => {
  const r = S.decide(order({ dest: '32801', ship: '2026-12-07' }), real(ORIGIN), real('32801'), null);
  /* About zone 6: Priority Mail takes 3 days (Thu Dec 10), plus a spare day (Fri Dec 11), so the trip's
     last night is Thu Dec 10. The forecast reaches Fri Dec 4 today and gains a day each day, so it
     covers that whole trip 6 days from Nov 28: Fri Dec 4. */
  eq(r.checkAgain, '2026-12-04', 'check again');
  has(r.why[0], 'only goes as far as Friday, Dec 4', 'why');
  has(r.next.join(' '), 'A sooner day that passes: Wednesday, Dec 2', 'sooner day');
  return expectVerdict(r, 'TOO_EARLY', { tone: 'wait' }) + ' / ' + r.next.join(' ');
});
test('real forecast covers the ship date but not the whole trip (Wed Dec 2 to Orlando): judged on what it has, and says which nights are missing', () => {
  const r = S.decide(order({ dest: '32801', ship: WED }), real(ORIGIN), real('32801'), null);
  eq(r.missing, ['2026-12-05', '2026-12-06'], 'missing nights');
  const w = r.warnings.filter(x => x.kind === 'partial')[0];
  ok(w, 'partial warning present');
  has(w.text, 'Sat Dec 5 and Sun Dec 6', 'warning');
  return expectVerdict(r, 'PRIORITY', { heatPack: true }) + ' / ' + w.text;
});
test('real forecast cut to its first 4 periods: Monday is out of reach, Too early to tell', () => {
  const r = S.decide(order({ dest: '32801' }), cut(real(ORIGIN), 4), cut(real('32801'), 4), null);
  return expectVerdict(r, 'TOO_EARLY');
});
test('one end shorter than the other: missing nights are listed, answer uses the rest', () => {
  const r = S.decide(order({ dest: '32801' }), flat(ORIGIN, 45), cut(flat('32801', 45), 8), null);
  eq(r.missing, ['2026-12-02', '2026-12-03'], 'missing nights');
  return expectVerdict(r, 'PRIORITY', { heatPack: true });
});
test('no forecast at all for one end: says so instead of guessing', () => {
  const r = S.decide(order(), real(ORIGIN), null, null);
  has(r.why[0], "the buyer's end", 'why');
  return expectVerdict(r, 'NO_WEATHER');
});

group = 'Missing ZIP';
test('32802 (a PO box ZIP) is not in the table: falls back to the average of the 328 ZIPs and says approximate', () => {
  const z = S.lookupZip(TABLE, '32802');
  eq(z.approx, true, 'approx');
  ok(z.basedOn > 10, 'based on several ZIPs');
  ok(Math.abs(z.lat - 28.5) < 0.5 && Math.abs(z.lon + 81.3) < 0.5, 'near Orlando');
  const r = S.decide(order({ dest: '32802' }), flat(ORIGIN, 60), flat('32801', 60), null);
  collect(r);
  has(r.notes.join(' '), 'ZIP 32802 is not in the ZIP table', 'note');
  has(r.notes.join(' '), 'approximate', 'note');
  return 'average of ' + z.basedOn + ' ZIPs at ' + z.lat + ', ' + z.lon + ' / ' + r.notes[r.notes.length - 1];
});
test('a ZIP with nothing sharing its first three digits (00501, 09012) is reported as unknown', () => {
  eq([S.lookupZip(TABLE, '00501'), S.lookupZip(TABLE, '09012')], [null, null], 'lookups');
  return 'both return nothing, and the page asks for a different ZIP';
});
test('exact ZIPs come back to two decimals of the Census point', () => {
  const want = { '13617': [44.58, -75.14], '32801': [28.54, -81.37], '55401': [44.99, -93.27], '90012': [34.07, -118.24], '00601': [18.18, -66.75], '99501': [61.22, -149.86], '96910': [13.45, 144.75] };
  Object.keys(want).forEach(z => { const s = S.lookupZip(TABLE, z); eq([s.lat, s.lon, s.approx], [want[z][0], want[z][1], false], z); });
  return Object.keys(want).join(', ');
});
test('ZIP input forms: ZIP+4 is accepted, short or wrong text is not', () => {
  eq([S.normalizeZip('32801-1234'), S.normalizeZip(' 32801 '), S.normalizeZip('3280'), S.normalizeZip('abcde'), S.normalizeZip('6510', true)],
    ['32801', '32801', null, null, '06510'], 'normalize');
  return '32801-1234 reads as 32801';
});
test('weather taken from a nearby ZIP is stated in the notes', () => {
  const r = S.decide(order({ dest: '33037', destExtra: { weatherZip: '33070', weatherMiles: 17.2 } }), flat(ORIGIN, 60), real('33070'), null);
  collect(r);
  has(r.notes.join(' '), 'comes from nearby ZIP 33070, about 17 miles away', 'note');
  return r.notes[r.notes.length - 1];
});

group = 'Real forecasts, saved ' + TODAY;
test('real forecast: Canton to Orlando, FL, ship Mon Nov 30: Hold (23 at Canton Monday night), next passing day Wed Dec 2', () => {
  const r = S.decide(order({ dest: '32801' }), real(ORIGIN), real('32801'), null);
  eq([r.coldest.temp, r.coldest.end, S.fromDayNum(r.coldest.day), r.zone], [23, 'origin', '2026-11-30', 6], 'coldest');
  eq(r.nextShip.date, '2026-12-02', 'next ship day');
  has(r.why[0], 'at your end (Canton, NY)', 'why');
  return expectVerdict(r, 'HOLD') + ' / ' + r.why.join(' ') + ' ' + r.next.join(' ');
});
test('real forecast: Canton to Minneapolis, MN, ship Mon Nov 30: Hold, and no later day in the forecast passes', () => {
  const r = S.decide(order({ dest: '55401' }), real(ORIGIN), real('55401'), null);
  eq([r.nextShip, r.checkAgain, r.zone], [null, '2026-12-03', 5], 'next');
  return expectVerdict(r, 'HOLD') + ' / ' + r.next.join(' ');
});
test('real forecast: Canton to Los Angeles, CA, ship Mon Nov 30: Hold', () => {
  const r = S.decide(order({ dest: '90012' }), real(ORIGIN), real('90012'), null);
  eq(r.zone, 8, 'zone');
  return expectVerdict(r, 'HOLD') + ' / ' + r.next.join(' ');
});
test('real forecast: Canton to Orlando, ship Wed Dec 2: Priority Mail with a heat pack (34 at Canton)', () => {
  const r = S.decide(order({ dest: '32801', ship: WED }), real(ORIGIN), real('32801'), null);
  eq(r.coldest.temp, 34, 'coldest');
  eq(r.deliver, '2026-12-05', 'arrival');
  has(r.packing, 'taped inside the lid, wrapped in paper, never touching the plant', 'packing line');
  return expectVerdict(r, 'PRIORITY', { heatPack: true }) + ' / ' + r.trip;
});
test('real forecast: Canton to Minneapolis, ship Wed Dec 2: Hold (27 at Minneapolis Friday night)', () => {
  const r = S.decide(order({ dest: '55401', ship: WED }), real(ORIGIN), real('55401'), null);
  eq([r.coldest.temp, r.coldest.end, S.fromDayNum(r.coldest.day)], [27, 'dest', '2026-12-04'], 'coldest');
  return expectVerdict(r, 'HOLD') + ' / ' + r.why[0];
});
test('real forecast: with buyer accepts winter risk, Monday to Orlando ships at buyer\'s risk (23 is not under 20)', () => {
  const r = S.decide(order({ dest: '32801', risk: true }), real(ORIGIN), real('32801'), null);
  return expectVerdict(r, 'PRIORITY', { buyerRisk: true, heatPack: true });
});

group = 'Reading the forecast';
test('each night is filed under the date it begins (Monday night is Nov 30)', () => {
  const f = S.readForecast(real(ORIGIN));
  eq([f.lows[S.toDayNum('2026-11-30')], f.lows[S.toDayNum('2026-12-01')], f.highs[S.toDayNum('2026-11-30')]], [23, 26, 48], 'values');
  eq([S.fromDayNum(f.firstNight), S.fromDayNum(f.lastNight)], ['2026-11-28', '2026-12-04'], 'reach');
  return 'Mon night 23, Tue night 26, Mon high 48; nights Nov 28 to Dec 4';
});
test('an "Overnight" period after midnight belongs to the night before, so it never counts as tonight', () => {
  const f = clone(real(ORIGIN));
  f.properties.periods[0] = Object.assign({}, f.properties.periods[1], { name: 'Overnight', startTime: '2026-11-29T01:00:00-05:00', endTime: '2026-11-29T06:00:00-05:00', temperature: 5 });
  const read = S.readForecast(f);
  eq(read.lows[S.toDayNum('2026-11-28')], 5, 'Overnight low is filed under Nov 28');
  return 'filed under Sat Nov 28';
});
test('the newer temperature format (a value with a unit, in Celsius) reads the same', () => {
  const f = clone(real(ORIGIN));
  for (const p of f.properties.periods) { p.temperature = { unitCode: 'wmoUnit:degC', value: (p.temperature - 32) * 5 / 9 }; delete p.temperatureUnit; }
  eq(S.readForecast(f).lows, S.readForecast(real(ORIGIN)).lows, 'lows');
  return 'same lows as the plain format';
});
test('plain Celsius numbers are converted', () => {
  const f = clone(real(ORIGIN));
  for (const p of f.properties.periods) { p.temperature = 0; p.temperatureUnit = 'C'; }
  eq(S.readForecast(f).lows[S.toDayNum('2026-11-30')], 32, 'low');
  return '0 C reads as 32 F';
});
test('junk in place of a forecast is refused, not guessed at', () => {
  eq([S.readForecast(null), S.readForecast({}), S.readForecast({ properties: { periods: [] } }), S.readForecast('x')], [null, null, null, null], 'results');
  return 'returns nothing';
});
test('coordinates are sent with at most four decimals and no trailing zeros', () => {
  eq([S.fmtCoord(44.58), S.fmtCoord(-75.14), S.fmtCoord(44.5805312), S.fmtCoord(44), S.fmtCoord(-0.00001), S.fmtCoord(100)], ['44.58', '-75.14', '44.5805', '44', '0', '100'], 'formats');
  return '44.58, -75.14';
});

group = 'Coldest point';
test('the coldest night at either end is the one that counts, and the answer names it', () => {
  const r = S.decide(order(), setNights(flat(ORIGIN, 45), { '2026-12-01': 33 }), flat(NEAR, 45), null);
  eq([r.coldest.temp, r.coldest.end, S.fromDayNum(r.coldest.day), r.coldest.part], [33, 'origin', '2026-12-01', 'night'], 'coldest');
  has(r.why[0], '33°F on the night of Tuesday, Dec 1, at your end (Canton, NY)', 'why');
  return expectVerdict(r, 'PRIORITY', { heatPack: true }) + ' / ' + r.why[0];
});
test('the night before the ship date does not count', () => {
  const r = S.decide(order(), setNights(flat(ORIGIN, 55), { '2026-11-28': 5, '2026-11-29': 5 }), flat(NEAR, 55), null);
  return expectVerdict(r, 'GROUND', { insulation: false });
});
test('a night after the last day the box could arrive does not count', () => {
  const r = S.decide(order(), setNights(flat(ORIGIN, 55), { '2026-12-04': 5 }), flat(NEAR, 55), null);
  return expectVerdict(r, 'GROUND', { insulation: false });
});
test('a daytime high colder than every night is used (cold front on the last day)', () => {
  const r = S.decide(order(), flat(ORIGIN, 40), setDays(flat(NEAR, 40), { '2026-12-03': 25 }), null);
  eq([r.coldest.temp, r.coldest.part, r.coldest.end], [25, 'day', 'dest'], 'coldest');
  has(r.why[0], 'the daytime high on Thursday, Dec 3', 'why');
  return expectVerdict(r, 'HOLD') + ' / ' + r.why[0];
});

group = 'Heat warning at 90';
test('highs set to 90: heat warning, still a ship', () => {
  const r = both(NEAR, 60, 90);
  const w = r.warnings.filter(x => x.kind === 'heat')[0];
  ok(w, 'heat warning present');
  has(w.text, 'Ship on a Monday or Tuesday, leave out any heat pack, and think about Priority Mail', 'warning');
  return expectVerdict(r, 'GROUND') + ' / ' + w.text;
});
test('highs set to 89: no heat warning', () => {
  const r = both(NEAR, 60, 89);
  eq(r.warnings.filter(x => x.kind === 'heat').length, 0, 'heat warnings');
  return expectVerdict(r, 'GROUND');
});
test('heat warning on a heat pack order: the heat pack is left out and the packing line says so', () => {
  const r = both(FAR, 45, 92);
  has(r.packing, 'Leave the heat pack out', 'packing');
  ok(r.warnings.some(x => x.kind === 'heat'), 'heat warning present');
  return expectVerdict(r, 'PRIORITY', { heatPack: false, heatPackSkipped: true, tone: 'pri' }) + ' / ' + r.packing;
});
test('heat warning on a Wednesday says it is late in the week', () => {
  const r = both(NEAR, 60, 95, { ship: WED });
  collect(r);
  has(r.warnings.filter(x => x.kind === 'heat')[0].text, 'Wednesday is late in the week for a hot trip', 'warning');
  return 'ok';
});
test('a hold stays a hold in heat, with no heat warning', () => {
  const r = S.decide(order(), flat(ORIGIN, 25, 40), flat(NEAR, 70, 95), null);
  eq(r.warnings.length, 0, 'warnings');
  return expectVerdict(r, 'HOLD');
});

group = 'Lows typed in by hand';
test('typed lows 28 and 60: Hold', () => {
  const r = S.decide(order(), { manual: true, low: 28 }, { manual: true, low: 60 }, null);
  has(r.why[0], 'the low you typed in for your end', 'why');
  has(r.notes.join(' '), 'typed in for both ends', 'note');
  return expectVerdict(r, 'HOLD') + ' / ' + r.next.join(' ');
});
test('typed lows 45 and 60, about zone 4: Ground Advantage with insulation', () => expectVerdict(S.decide(order(), { manual: true, low: '45' }, { manual: true, low: '60' }, null), 'GROUND', { insulation: true }));
test('typed lows 45 and 60, about zone 5: Priority Mail with a heat pack', () => expectVerdict(S.decide(order({ dest: FAR }), { manual: true, low: 45 }, { manual: true, low: 60 }, null), 'PRIORITY', { heatPack: true }));
test('typed low for the buyer only, real forecast at the origin', () => {
  const r = S.decide(order({ ship: WED }), real(ORIGIN), { manual: true, low: 60 }, null);
  eq([r.coldest.temp, r.coldest.end], [34, 'origin'], 'coldest');
  has(r.notes.join(' '), "typed in for the buyer's end", 'note');
  return expectVerdict(r, 'PRIORITY', { heatPack: true });
});
test('typed hottest day of 95: heat warning', () => {
  const r = S.decide(order(), { manual: true, low: 60 }, { manual: true, low: 70, high: 95 }, null);
  ok(r.warnings.some(x => x.kind === 'heat'), 'heat warning present');
  return expectVerdict(r, 'GROUND');
});
test('an empty typed low is refused', () => expectVerdict(S.decide(order(), { manual: true, low: '' }, { manual: true, low: 60 }, null), 'NO_WEATHER'));

group = 'Settings change the answer';
test('hold line lowered to 25: a 28 degree night ships with a heat pack', () => {
  const r = S.decide(order(), flat(ORIGIN, 28), flat(NEAR, 28), { holdBelow: 25 });
  return expectVerdict(r, 'PRIORITY', { heatPack: true, buyerRisk: false });
});
test('Ground with insulation allowed out to zone 5: 45 degrees to Chicago goes Ground', () => expectVerdict(S.decide(order({ dest: FAR }), flat(ORIGIN, 45), flat(FAR, 45), { nearZoneMax: 5 }), 'GROUND', { insulation: true }));
test('value upgrade moved to $40: a $45 order goes Priority Mail', () => expectVerdict(S.decide(order(), flat(ORIGIN, 60), flat(NEAR, 60), { valueUpgrade: 40 }), 'PRIORITY', { upgraded: true }));
test('no spare day: the trip ends on the estimate', () => {
  const r = S.decide(order({ dest: FAR }), flat(ORIGIN, 60), flat(FAR, 60), { bufferDays: 0 });
  collect(r);
  eq(r.ground, { days: 4, deliver: '2026-12-04', lastDay: '2026-12-04' }, 'Ground trip');
  return 'last day Fri Dec 4';
});
test('a 96-hour heat pack setting shows in the packing line', () => {
  const r = S.decide(order(), flat(ORIGIN, 35), flat(NEAR, 35), { heatPackHours: 96 });
  collect(r);
  has(r.packing, 'one 96-hour heat pack', 'packing');
  return r.packing;
});
test('numbers out of order are reported, not saved', () => {
  const c = S.cleanSettings({ holdBelow: 45, coolLow: 40 });
  ok(c.problems.length >= 1, 'a problem is reported');
  has(c.problems.join(' '), 'hold temperature', 'problem text');
  return c.problems[0];
});
test('bad or missing stored settings fall back to the defaults', () => {
  eq(S.cleanSettings(null).settings, S.DEFAULTS, 'null');
  eq(S.cleanSettings('junk').settings, S.DEFAULTS, 'junk');
  eq(S.cleanSettings({ warmLow: 'abc' }).settings.warmLow, 50, 'bad number keeps the default');
  ok(S.cleanSettings({ shipDays: [] }).problems.length === 1, 'empty ship days is a problem');
  return 'defaults used';
});
test('the rules text is written from the settings', () => {
  const text = JSON.stringify(S.describeRules({ holdBelow: 28, shipDays: [1, 2], valueUpgrade: 75 }));
  has(text, 'Under 28°F: hold', 'hold line');
  has(text, 'You ship on Monday and Tuesday', 'ship days');
  has(text, '$75 or more', 'value');
  allText.push(text);
  allText.push(JSON.stringify(S.describeRules(null)));
  return 'hold line, ship days and value all follow the settings';
});

group = 'Off the mainland';
test('Honolulu gets a warning that Ground Advantage can take a week or more', () => {
  const r = S.decide(order({ dest: '96813' }), flat(ORIGIN, 65), flat(ORIGIN, 65), null);
  ok(r.warnings.some(x => x.kind === 'offshore'), 'offshore warning present');
  eq(r.zone, 8, 'zone');
  return expectVerdict(r, 'GROUND');
});

group = 'Batch lines';
test('lines are read as ZIP, value, label, with an optional risk word', () => {
  const rows = S.parseBatch('ZIP, value, label\n32801, 45, order 1042\n55401, $72.50\n90012, 28, ping mix, risk\n6510 30\n\nnot a zip\n13617-1234\t12\tlocal, pickup');
  eq(rows.map(r => [r.zip, r.value, r.label, r.risk, !!r.problem]),
    [['32801', 45, 'order 1042', false, false], ['55401', 72.5, '', false, false], ['90012', 28, 'ping mix', true, false],
      ['06510', 30, '', false, false], [null, null, '', false, true], ['13617', 12, 'local, pickup', false, false]], 'rows');
  return rows.length + ' rows; the header line is skipped; "6510" reads as 06510; a bad line is kept and flagged';
});
test('holds sort first, then too early, then heat pack orders, then the rest', () => {
  const ranks = [['GROUND', false], ['PRIORITY', true], ['HOLD', false], ['PRIORITY', false], ['TOO_EARLY', false]].map(v => S.sortRank(v[0], v[1]));
  eq(ranks, [5, 3, 0, 4, 1], 'ranks');
  return 'Hold, Too early, Priority with heat pack, Priority, Ground';
});

group = 'Random orders';
test('5,000 random orders (any ZIP, any weather, any date in 2026 to 2028, typed or fetched): no crash, no nonsense, rules hold', () => {
  let seed = 20261128;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const pickInt = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const zips = [];
  for (let n = 0; n < 100000; n++) if (TABLE.index[n] >= 0) zips.push(String(n).padStart(5, '0'));
  const base = real(ORIGIN), counts = {};
  for (let i = 0; i < 5000; i++) {
    const today = S.toDayNum('2026-01-01') + pickInt(0, 1000);
    const shift = today - S.toDayNum(TODAY);
    const make = () => {
      if (rnd() < 0.15) return { manual: true, low: pickInt(-20, 80), high: rnd() < 0.3 ? pickInt(40, 110) : null };
      const f = shifted(base, shift), mid = pickInt(-15, 85), swing = pickInt(0, 25);
      for (const p of f.properties.periods) p.temperature = p.isDaytime ? mid + swing + pickInt(-6, 12) : mid + pickInt(-8, 8);
      return rnd() < 0.2 ? cut(f, pickInt(1, 13)) : f;
    };
    const o = spot(zips[pickInt(0, zips.length - 1)]), d = spot(rnd() < 0.05 ? '32802' : zips[pickInt(0, zips.length - 1)]);
    const value = rnd() < 0.1 ? null : pickInt(0, 150) + (rnd() < 0.3 ? 0.99 : 0);
    const ord = { today: S.fromDayNum(today), shipDate: S.fromDayNum(today + pickInt(-2, 12)), value, acceptsRisk: rnd() < 0.3, origin: o, dest: d };
    const r = S.decide(ord, make(), make(), null);
    counts[r.verdict] = (counts[r.verdict] || 0) + 1;
    const text = [r.title, r.label, r.head, r.head2, r.sub, r.shipLine, r.trip, r.packing, r.reminder, r.short].concat(r.why, r.notes, r.next, r.warnings.map(w => w.title + ' ' + w.text), r.moved ? [r.moved.text] : []).join(' | ');
    ok(['GROUND', 'PRIORITY', 'HOLD', 'TOO_EARLY'].indexOf(r.verdict) !== -1, 'unexpected verdict ' + r.verdict);
    ok(!/undefined|NaN|null|Invalid|\[object/.test(text), 'nonsense in text: ' + text);
    ok(S.toDayNum(r.shipDate) >= today && [1, 2, 3].indexOf(S.weekdayOf(S.toDayNum(r.shipDate))) !== -1 && !S.holidayName(S.toDayNum(r.shipDate)), 'ship date is an allowed day');
    if (r.verdict === 'GROUND') ok(r.groundColdest.temp >= 40 && (r.groundColdest.temp >= 50 || r.zone <= 4) && (value == null || value < 60) && !r.heatPack, 'Ground rule broken');
    if (r.verdict === 'PRIORITY' && !r.upgraded) ok(r.priorityColdest.temp >= (r.buyerRisk ? 20 : 32), 'Priority rule broken');
    if (r.verdict === 'PRIORITY' && r.upgraded) ok(value >= 60 && r.groundColdest.temp >= 40, 'upgrade rule broken');
    if (r.verdict === 'HOLD') ok(r.priorityColdest.temp < 32 && !r.heatPack && !r.service && (r.priorityColdest.temp < 20 || !ord.acceptsRisk), 'Hold rule broken');
    if (r.heatPack) ok(r.verdict === 'PRIORITY' && r.priorityColdest.temp < 50 && (!r.hottest || r.hottest.temp < 90), 'heat pack rule broken');
    if (r.buyerRisk) ok(ord.acceptsRisk && r.priorityColdest.temp < 32 && r.priorityColdest.temp >= 20, 'buyer risk rule broken');
    if (r.verdict === 'HOLD' || r.verdict === 'TOO_EARLY') ok(r.next.length >= 1, 'a hold or too early answer must say what to do next');
    if (r.verdict === 'GROUND' || r.verdict === 'PRIORITY') ok(/about zone \d/.test(r.trip) && /should arrive/.test(r.trip) && r.packing.length > 10, 'ship answer is missing zone, arrival or packing');
  }
  return Object.keys(counts).sort().map(k => k + ' ' + counts[k]).join(', ');
});

group = 'Wording';
test('every answer names the low, where, which night, about which zone and the arrival day', () => {
  const r = S.decide(order({ dest: '32801', ship: WED }), real(ORIGIN), real('32801'), null);
  const text = r.why.join(' ') + ' ' + r.trip;
  ['34°F', 'night of Wednesday, Dec 2', 'at your end (Canton, NY)', 'about zone 6', 'should arrive Saturday, Dec 5'].forEach(part => has(text, part, 'reasons'));
  return text;
});
test('no em dashes or en dashes in any text the rules produce', () => {
  const joined = allText.join('\n');
  ok(joined.length > 5000, 'collected a good amount of text');
  const dashes = new RegExp('[' + String.fromCharCode(0x2012, 0x2013, 0x2014, 0x2015) + ']');     /* figure, en, em and bar dashes */
  ok(!dashes.test(joined), 'found a dash character');
  return allText.length + ' pieces of text checked';
});

/* ================= Report ================= */

const passed = results.filter(r => r.ok).length, failed = results.length - passed;
console.log('\n' + passed + ' passed, ' + failed + ' failed, ' + results.length + ' total');

function cell(t) { return String(t).replace(/\|/g, '/').replace(/\n/g, ' '); }
let md = '# Ship or Hold: test results\n\n';
md += 'Decision function tests: **' + passed + ' passed, ' + failed + ' failed** (' + results.length + ' total).\n\n';
md += '- Run on: ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC, Node ' + process.version + '\n';
md += '- Code under test: the `logic` script block inside `ship-or-hold.html`, loaded directly from that file\n';
md += '- Fixtures: real api.weather.gov responses saved ' + manifest.savedAt + ' for ZIPs ' + Object.keys(manifest.zips).join(', ') + '\n';
md += '- "Set to" in a test name means a real saved response with only its temperature numbers overwritten. "Real forecast" means the saved response untouched.\n';
md += '- Run it yourself: `node tests/run-tests.js`\n\n';
let last = '';
for (const r of results) {
  if (r.group !== last) {
    md += '\n## ' + r.group + '\n\n| Result | Test | What came back |\n|---|---|---|\n';
    last = r.group;
  }
  md += '| ' + (r.ok ? 'PASS' : '**FAIL**') + ' | ' + cell(r.name) + ' | ' + cell(r.ok ? r.saw : r.error) + ' |\n';
}
const outFile = path.join(ROOT, 'TEST-RESULTS.md');
let existing = '';
try { existing = fs.readFileSync(outFile, 'utf8'); } catch (e) { existing = ''; }
const marker = '\n<!-- BROWSER-CHECKS -->\n';
const tail = existing.indexOf(marker) !== -1 ? existing.slice(existing.indexOf(marker)) : marker;
fs.writeFileSync(outFile, md + tail);
process.exit(failed ? 1 : 0);
