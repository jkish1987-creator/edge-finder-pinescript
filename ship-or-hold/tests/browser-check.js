#!/usr/bin/env node
/* Browser checks for ship-or-hold.html, run in headless Chromium through Playwright.

   node tests/browser-check.js            saved forecasts, a fixed clock, and the network-off checks
   node tests/browser-check.js --live     the same page against the live weather service (FL, MN, CA)

   Needs the "playwright" package and its Chromium. Set PROXY=http://host:port if the
   machine reaches the internet through a proxy. Results are added to TEST-RESULTS.md. */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const PAGE_URL = 'file://' + path.join(ROOT, 'ship-or-hold.html');
const FIX = path.join(__dirname, 'fixtures');
const LIVE = process.argv.includes('--live');
const SHOTS = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const manifest = JSON.parse(fs.readFileSync(path.join(FIX, 'manifest.json'), 'utf8'));
const byPoint = {}, byForecast = {};
for (const [zip, e] of Object.entries(manifest.zips)) { byPoint[e.pointsUrl] = zip; if (e.forecastUrl) byForecast[e.forecastUrl] = zip; }

const results = [];
const hosts = new Set();
const pageErrors = [];
async function check(name, fn) {
  const entry = { name, ok: true, saw: '' };
  try { entry.saw = String((await fn()) || ''); } catch (e) { entry.ok = false; entry.saw = e.message.split('\n')[0]; }
  results.push(entry);
  console.log((entry.ok ? 'PASS  ' : 'FAIL  ') + name + (entry.ok ? '' : '\n        ' + entry.saw));
}
function must(cond, what) { if (!cond) throw new Error(what); }
function has(text, part) { if (String(text).indexOf(part) === -1) throw new Error('expected to see "' + part + '" in: ' + String(text).replace(/\s+/g, ' ').slice(0, 400)); }
function hasAnyCase(text, part) { has(String(text).toUpperCase(), String(part).toUpperCase()); }

const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/geo+json' };
/* Serve the saved responses in place of the weather service. flaky: fail the first N calls with a 503. */
async function useFixtures(page, opts) {
  const state = { calls: 0, failFirst: (opts && opts.failFirst) || 0 };
  await page.route('https://api.weather.gov/**', route => {
    const url = route.request().url();
    state.calls += 1;
    if (state.failFirst > 0) { state.failFirst -= 1; return route.fulfill({ status: 503, headers: CORS, body: JSON.stringify({ title: 'Service Unavailable', status: 503 }) }); }
    if (byPoint[url]) return route.fulfill({ status: 200, headers: CORS, body: fs.readFileSync(path.join(FIX, 'points-' + byPoint[url] + '.json')) });
    if (byForecast[url]) {
      const zip = byForecast[url];
      return route.fulfill({ status: manifest.zips[zip].forecastStatus, headers: CORS, body: fs.readFileSync(path.join(FIX, 'forecast-' + zip + '.json')) });
    }
    return route.fulfill({ status: 404, headers: CORS, body: JSON.stringify({ title: 'Data Unavailable For Requested Point', status: 404 }) });
  });
  return state;
}
function watch(page) {
  page.on('request', r => { const u = r.url(); hosts.add(u.startsWith('file:') ? 'file (the page itself)' : (u.startsWith('data:') ? 'data (inline)' : new URL(u).host)); });
  page.on('pageerror', e => pageErrors.push(e.message));
}
async function newPage(browser, opts) {
  opts = opts || {};
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 390, height: 844 }, deviceScaleFactor: opts.scale || 1, hasTouch: true, isMobile: true,
    timezoneId: 'America/New_York', locale: 'en-US', colorScheme: opts.dark ? 'dark' : 'light'
  });
  const page = await ctx.newPage();
  if (!LIVE) await page.clock.install({ time: new Date('2026-11-28T17:40:00-05:00') });
  if (opts.init) await page.addInitScript(opts.init);
  watch(page);
  return page;
}
async function answer(page) { await page.waitForSelector('#results .card, #results .manual', { timeout: 30000 }); return (await page.innerText('#results')).replace(/\s+/g, ' '); }
async function checkOne(page, zip, value, chip) {
  await oneMode(page);
  await page.fill('#zip', zip);
  await page.fill('#value', value == null ? '' : String(value));
  if (chip) await page.click('#oneChips .chip:nth-child(' + chip + ')');
  await page.click('#oneGo');
  return answer(page);
}
async function openPanel(page, id) { await page.evaluate(i => { document.getElementById(i).open = true; }, id); }
async function oneMode(page) { if (await page.getAttribute('#modeOne', 'aria-pressed') !== 'true') await page.click('#modeOne'); }
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name), fullPage: true }); }

async function fixtureRun(browser) {
  let page = await newPage(browser);
  await useFixtures(page);
  await page.goto(PAGE_URL);

  await check('page opens with no script errors, and the default ship date is the next ship day (Mon Nov 30)', async () => {
    must((await page.title()) === 'Ship or Hold Checker', 'title');
    const pressed = await page.getAttribute('#oneChips .chip[aria-pressed="true"]', 'data-date');
    must(pressed === '2026-11-30', 'default chip was ' + pressed);
    must(pageErrors.length === 0, 'script errors: ' + pageErrors.join('; '));
    return 'default ship date ' + pressed;
  });
  await check('one order, Orlando FL 32801, $45, Monday: Hold with the numbers, the next passing day, and the marketplace reminder', async () => {
    const t = await checkOne(page, '32801', 45);
    ['HOLD', '23°F', 'night of Monday, Nov 30', 'at your end (Canton, NY)', 'about zone 6', 'Next ship day that passes: Wednesday, Dec 2', "ship-by date on the marketplace", 'Forecast fetched 5:40 PM today'].forEach(p => hasAnyCase(t, p));
    return 'Hold, 23°F Monday night at Canton, next day Wed Dec 2';
  });
  await shot(page, 'phone-hold.png');
  await check('the verdict has an icon and words, not color alone', async () => {
    must(await page.locator('#results .card .glyph svg use').count() === 1, 'icon missing');
    has(await page.innerText('#results .card .head'), 'HOLD');
    return 'icon plus the word HOLD';
  });
  await check('same order on Wednesday: Ship Priority + heat pack, with the packing line and the nights not forecast yet', async () => {
    const t = await checkOne(page, '32801', 45, 3);
    ['SHIP PRIORITY', '+ HEAT PACK', '34°F', 'should arrive Saturday, Dec 5', 'taped inside the lid, wrapped in paper, never touching the plant', 'Sat Dec 5 and Sun Dec 6'].forEach(p => has(t, p));
    must(await page.locator('#results .card.t-heat').count() === 1, 'heat pack styling');
    return 'Priority Mail with a heat pack, arrives Sat Dec 5';
  });
  await page.click('#results .numbers summary');
  await shot(page, 'phone-heat-pack.png');
  await check('buyer accepts winter risk on Monday: ships with the tag "At buyer\'s risk"', async () => {
    await page.check('#risk');
    const t = await checkOne(page, '32801', 45, 1);
    has(t, "AT BUYER'S RISK");
    await page.uncheck('#risk');
    return 'tag shown';
  });
  await check('Minneapolis MN 55401 and Los Angeles CA 90012 on Monday both return a verdict with reasons', async () => {
    const mn = await checkOne(page, '55401', 30, 1);
    has(mn, 'HOLD'); has(mn, 'about zone 5'); has(mn, 'No ship day in this forecast passes');
    const ca = await checkOne(page, '90012', 30, 1);
    has(ca, 'HOLD'); has(ca, 'about zone 8');
    return 'MN: Hold, about zone 5. CA: Hold, about zone 8';
  });
  await check('picking a Thursday moves to the next ship day and says so; beyond the forecast it says Too early to tell', async () => {
    await page.fill('#oneDate', '2026-12-03');
    await page.dispatchEvent('#oneDate', 'change');
    await page.fill('#zip', '60601');
    await page.click('#oneGo');
    const t = await answer(page);
    ['TOO EARLY TO TELL', 'You picked Thursday, Dec 3, which is not one of your ship days', 'Monday, Dec 7', 'Check again on Thursday, Dec 3'].forEach(p => has(t, p));
    await page.click('#oneChips .chip:nth-child(1)');
    return 'moved to Mon Dec 7, check again Thu Dec 3';
  });
  await shot(page, 'phone-too-early.png');
  await check('a $59.99 order ships Ground and a $60 order ships Priority Mail (origin set to the Florida Keys for this check, so both ends are warm)', async () => {
    await openPanel(page, 'setPanel');
    await page.fill('#setOrigin', '33070');
    await page.dispatchEvent('#setOrigin', 'change');
    const low = await checkOne(page, '33070', 59.99, 1);
    has(low, 'SHIP GROUND'); has(low, 'no extras');
    const high = await checkOne(page, '33070', 60, 1);
    has(high, 'SHIP PRIORITY'); has(high, '$60 or more');
    await page.fill('#setOrigin', '13617');
    await page.dispatchEvent('#setOrigin', 'change');
    await openPanel(page, 'setPanel');
    return '$59.99 Ground Advantage, $60 Priority Mail';
  });
  await check('a ZIP that is not in the table, and a bad order value, get a plain message instead of an answer', async () => {
    await page.fill('#zip', '00501');
    await page.click('#oneGo');
    has(await page.innerText('#zipError'), 'is not in the ZIP table');
    await page.fill('#zip', '32801');
    await page.fill('#value', 'abc');
    await page.click('#oneGo');
    has(await page.innerText('#valueError'), 'Type the order value as a number');
    await page.fill('#value', '');
    return 'messages shown';
  });
  await check('a ZIP whose center has no forecast (Key Largo 33037) uses the nearest ZIP that does, and says so', async () => {
    const t = await checkOne(page, '33037', 20, 3);
    has(t, 'comes from nearby ZIP 33070');
    return 'used ZIP 33070';
  });

  await check('batch: seven lines give one row each, holds first, with a heat pack count', async () => {
    await page.click('#modeBatch');
    await page.fill('#batchText', '32801, 45, order 1042\n55401, 72.50\n90012, 28, ping mix, risk\n33037, 20, keys\n23219, 80\nnot a zip\n32802, 15, po box');
    await page.click('#batchChips .chip:nth-child(3)');
    await page.click('#batchGo');
    await page.waitForSelector('#results .summary');
    const sum = (await page.innerText('#results .summary')).replace(/\s+/g, ' ');
    ['7 lines read', 'For shipping Wednesday, Dec 2', '1 hold', '4 to ship', '4 heat packs needed', '1 waiting for a low', '1 line to fix'].forEach(p => has(sum, p));
    const first = (await page.innerText('#results .rows > li:first-child')).replace(/\s+/g, ' ');
    has(first, 'Hold'); has(first, '55401');
    return sum;
  });
  await shot(page, 'phone-batch.png');
  await check('batch: typing a low for the ZIP with no forecast gives that order an answer too', async () => {
    await page.fill('#results input[data-zip="32802"]', '62');
    await page.click('#results .manual button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('#results .rows > li').length === 7);
    const sum = (await page.innerText('#results .summary')).replace(/\s+/g, ' ');
    has(sum, '5 to ship');
    const all = (await page.innerText('#results .rows')).replace(/\s+/g, ' ');
    has(all, 'po box / ZIP 32802');
    return sum;
  });
  await check('batch: a row opens to show the full reasons', async () => {
    await page.click('#results .rows > li:first-child summary');
    hasAnyCase(await page.innerText('#results .rows > li:first-child'), 'What to do next');
    return 'row opened';
  });

  await check('settings: lowering the hold line to 20 changes Monday to Orlando from Hold to a heat pack shipment, and it is saved on the device', async () => {
    await openPanel(page, 'setPanel');
    await page.fill('#setHold', '20');
    await page.dispatchEvent('#setHold', 'change');
    has(await page.innerText('#setStatus'), 'Saved on this device');
    const t = await checkOne(page, '32801', 45, 1);
    has(t, '+ HEAT PACK');
    await page.reload();
    must((await page.inputValue('#setHold')) === '20', 'hold line was not kept after a reload');
    await openPanel(page, 'howPanel');
    has(await page.innerText('#rulesList'), 'Under 20°F: hold');
    return 'saved, kept after reload, and the rules text now says "Under 20°F: hold"';
  });
  await check('settings: numbers out of order are refused with a plain message', async () => {
    await openPanel(page, 'setPanel');
    await page.fill('#setHold', '60');
    await page.dispatchEvent('#setHold', 'change');
    const msg = await page.innerText('#setProblems');
    has(msg, 'The hold temperature (60°F) cannot be higher than');
    has(await page.innerText('#setStatus'), 'Not saved');
    return msg.replace(/\s+/g, ' ');
  });
  await check('settings: reset to defaults takes two taps and puts the hold line back to 32', async () => {
    await page.click('#resetBtn');
    has(await page.innerText('#resetBtn'), 'Tap again');
    await page.click('#resetBtn');
    must((await page.inputValue('#setHold')) === '32', 'hold line after reset');
    has(await page.innerText('#setStatus'), 'Back to the defaults');
    await page.reload();
    must((await page.inputValue('#setHold')) === '32', 'hold line after reset and reload');
    return 'back to 32';
  });
  await check('settings: "Test weather connection" reports success in plain words', async () => {
    await openPanel(page, 'setPanel');
    await page.click('#testBtn');
    await page.waitForFunction(() => /It works|did not work/.test(document.getElementById('testResult').textContent));
    const t = await page.innerText('#testResult');
    has(t, 'It works'); has(t, 'Canton, NY'); has(t, 'Friday, Dec 4');
    return t;
  });
  await check('changing the origin ZIP changes the answer (Tavernier FL to Orlando ships Ground on Monday)', async () => {
    await page.fill('#setOrigin', '33070');
    await page.dispatchEvent('#setOrigin', 'change');
    has(await page.innerText('#originPillZip'), '33070');
    const t = await checkOne(page, '32801', 20, 1);
    has(t, 'SHIP GROUND');
    await page.click('#resetBtn'); await page.click('#resetBtn');
    return 'Ship Ground from 33070';
  });
  await check('"How this decides" is written from the current settings', async () => {
    await openPanel(page, 'howPanel');
    const t = (await page.innerText('#rulesList')).replace(/\s+/g, ' ');
    ['You ship on Monday, Tuesday and Wednesday', 'zone 4 up to 600', 'zones 1 to 5 take 2 days', 'Under 32°F: hold', '$60 or more', '90°F or more'].forEach(p => has(t, p));
    return 'ship days, zones, transit days and every threshold appear';
  });
  await shot(page, 'phone-settings.png');
  await check('the footer states the limits', async () => {
    const t = (await page.innerText('footer')).replace(/\s+/g, ' ');
    ['Forecasts are estimates', 'the two ends of the trip, not at every stop in between', 'Transit times are estimates', 'a guide, not a guarantee', 'Only ZIP codes go in'].forEach(p => has(t, p));
    return 'all four limits and the privacy line are there';
  });
  await check('no sideways scrolling at 320, 390 and 768 pixels wide', async () => {
    const out = [];
    for (const w of [320, 390, 768]) {
      await page.setViewportSize({ width: w, height: 844 });
      await checkOne(page, '32801', 45, 3);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      must(over <= 0, 'overflow of ' + over + 'px at ' + w);
      out.push(w + 'px ok');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    return out.join(', ');
  });
  await check('tap targets are at least 44 pixels tall', async () => {
    const small = await page.evaluate(() => Array.from(document.querySelectorAll('button, input:not([type=checkbox]), summary, .check-row, .day'))
      .filter(n => n.offsetParent !== null && n.getBoundingClientRect().height < 44).map(n => (n.id || n.className || n.tagName) + ':' + Math.round(n.getBoundingClientRect().height)));
    must(small.length === 0, 'too small: ' + small.join(', '));
    return 'all visible controls pass';
  });
  await page.context().close();

  /* A temporary failure is retried, then the answer comes through. */
  page = await newPage(browser);
  const flaky = await useFixtures(page, { failFirst: 2 });
  await page.goto(PAGE_URL);
  await check('two failed requests (503) are retried after a short wait and the answer still arrives', async () => {
    const t = await checkOne(page, '32801', 45, 3);
    has(t, '+ HEAT PACK');
    must(flaky.calls >= 6, 'expected retries, saw ' + flaky.calls + ' calls');
    return flaky.calls + ' requests made for 4 needed';
  });
  await page.context().close();

  /* Dark theme renders too. */
  page = await newPage(browser, { dark: true, scale: SHOTS ? 2 : 1 });
  await useFixtures(page);
  await page.goto(PAGE_URL);
  await check('dark theme: the page follows the phone setting and the answer still reads', async () => {
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    must(bg === 'rgb(14, 20, 17)', 'background was ' + bg);
    has(await checkOne(page, '32801', 45, 3), '+ HEAT PACK');
    return 'dark background ' + bg;
  });
  await shot(page, 'phone-dark.png');
  await page.context().close();

  /* Light theme screenshots at phone sharpness for the report. */
  if (SHOTS) {
    page = await newPage(browser, { scale: 2 });
    await useFixtures(page);
    await page.goto(PAGE_URL);
    await page.screenshot({ path: path.join(SHOTS, 'report-start.png') });
    await checkOne(page, '32801', 45, 1);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SHOTS, 'report-hold.png') });
    await checkOne(page, '32801', 45, 3);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SHOTS, 'report-heat-pack.png') });
    await page.context().close();
  }
}

async function offlineRun(browser) {
  /* Network off: every request to the weather service fails. */
  let page = await newPage(browser);
  let attempts = 0;
  await page.route('https://api.weather.gov/**', route => { attempts += 1; return route.abort('internetdisconnected'); });
  await page.goto(PAGE_URL);
  await check('network off: instead of an error the page asks for the lows at each end', async () => {
    const t = await checkOne(page, '32801', 45, 1);
    has(t, 'Type in the lows to get an answer');
    must(await page.locator('#typedOrigin').count() === 1 && await page.locator('#typedDest').count() === 1, 'both low boxes present');
    return 'manual entry offered after ' + attempts + ' failed tries';
  });
  await shot(page, 'phone-manual.png');
  await check('network off: typed lows of 28 and 60 give Hold, marked as typed in', async () => {
    await page.fill('#typedOrigin', '28');
    await page.fill('#typedDest', '60');
    await page.click('#results .manual button[type="submit"]');
    const t = await answer(page);
    ['HOLD', '28°F, the low you typed in for your end', 'No forecast was fetched', 'about zone 6'].forEach(p => has(t, p));
    return 'Hold from typed lows';
  });
  await check('network off: typed lows of 45 and 60 give Priority Mail with a heat pack (about zone 6)', async () => {
    await page.click('#oneGo');
    await page.waitForSelector('#typedDest');
    must((await page.inputValue('#typedOrigin')) === '28', 'the low for your end is remembered for the next order');
    await page.fill('#typedOrigin', '45');
    await page.fill('#typedDest', '60');
    await page.click('#results .manual button[type="submit"]');
    const t = await answer(page);
    has(t, 'SHIP PRIORITY'); has(t, '+ HEAT PACK');
    return 'Ship Priority + heat pack from typed lows';
  });
  await check('network off: blank or nonsense lows are refused with a plain message', async () => {
    await page.click('#oneGo');
    await page.waitForSelector('#typedDest');
    await page.fill('#typedDest', 'cold');
    await page.click('#results .manual button[type="submit"]');
    has(await page.innerText('#results .manual .error'), 'plain number in degrees Fahrenheit');
    return 'message shown';
  });
  await check('network off: batch asks for your end once and each buyer ZIP once, then answers every line', async () => {
    await page.click('#modeBatch');
    await page.fill('#batchText', '32801, 45, a\n55401, 30, b\n32801, 70, c');
    await page.click('#batchGo');
    await page.waitForSelector('#results .manual');
    must(await page.locator('#results .manual input[data-zip]').count() === 2, 'one box per buyer ZIP');
    await page.fill('#batchOriginLow', '52');
    await page.fill('#results input[data-zip="32801"]', '60');
    await page.fill('#results input[data-zip="55401"]', '30');
    await page.click('#results .manual button[type="submit"]');
    await page.waitForFunction(() => document.querySelectorAll('#results .rows > li').length === 3);
    const sum = (await page.innerText('#results .summary')).replace(/\s+/g, ' ');
    ['1 hold', '2 to ship', '0 heat packs needed'].forEach(p => has(sum, p));
    return sum;
  });
  await check('network off: "Test weather connection" says so in plain words', async () => {
    await openPanel(page, 'setPanel');
    await page.click('#testBtn');
    await page.waitForFunction(() => /It works|did not work/.test(document.getElementById('testResult').textContent), null, { timeout: 30000 });
    const t = await page.innerText('#testResult');
    has(t, 'It did not work');
    return t;
  });
  await page.context().close();

  /* The device itself is offline (airplane mode). */
  page = await newPage(browser);
  await page.goto(PAGE_URL);
  await page.context().setOffline(true);
  await check('device offline (airplane mode): manual entry appears at once and says the device is offline', async () => {
    const started = Date.now();
    const t = await checkOne(page, '90012', 30, 1);
    has(t, 'This device is offline');
    has(t, 'Type in the lows to get an answer');
    await page.fill('#typedOrigin', '41');
    await page.fill('#typedDest', '52');
    await page.click('#results .manual button[type="submit"]');
    const after = await answer(page);
    has(after, 'SHIP PRIORITY'); has(after, 'about zone 8');
    return 'manual entry in ' + ((Date.now() - started) / 1000).toFixed(1) + ' seconds, then Ship Priority + heat pack from typed lows 41 and 52';
  });
  await page.context().close();

  /* A weather service that never answers. */
  page = await newPage(browser);
  await page.route('https://api.weather.gov/**', () => { /* leave the request hanging */ });
  await page.goto(PAGE_URL);
  await check('a weather service that hangs: within a few seconds the page offers typing the lows in by hand', async () => {
    const started = Date.now();
    await page.fill('#zip', '32801');
    await page.click('#oneGo');
    await page.waitForSelector('#results .busy .btn-text', { timeout: 9000 });
    const secs = (Date.now() - started) / 1000;
    await page.click('#results .busy .btn-text');
    await page.waitForSelector('#results .manual');
    has(await page.innerText('#results .manual'), 'You chose to type the lows in');
    return 'offered after ' + secs.toFixed(1) + ' seconds';
  });
  await page.context().close();

  /* A host that forbids the request outright (what a Claude artifact does). */
  page = await newPage(browser);
  await page.route('**/ship-or-hold.html', async route => {
    const body = fs.readFileSync(path.join(ROOT, 'ship-or-hold.html'), 'utf8');
    await route.fulfill({ status: 200, contentType: 'text/html', headers: { 'content-security-policy': "default-src 'unsafe-inline' data:; connect-src 'none'" }, body });
  });
  await page.goto('http://blocked.test/ship-or-hold.html');
  await check('a host that blocks outside requests: manual entry appears at once, with the reason', async () => {
    const started = Date.now();
    const t = await checkOne(page, '32801', 45, 1);
    has(t, 'not allowed to reach the weather service from where it is hosted');
    has(t, 'Type in the lows to get an answer');
    return 'manual entry in ' + ((Date.now() - started) / 1000).toFixed(1) + ' seconds';
  });
  await page.context().close();

  /* Storage that throws (private modes and some hosts). */
  page = await newPage(browser, { init: "Object.defineProperty(window, 'localStorage', { get: function () { throw new Error('blocked'); } });" });
  await useFixtures(page);
  await page.goto(PAGE_URL);
  await check('storage blocked: the page still works on the defaults and says settings will not be kept', async () => {
    has(await checkOne(page, '32801', 45, 1), 'HOLD');
    await openPanel(page, 'setPanel');
    await page.fill('#setHold', '20');
    await page.dispatchEvent('#setHold', 'change');
    has(await page.innerText('#setStatus'), 'this device would not save them');
    has(await checkOne(page, '32801', 45, 1), '+ HEAT PACK');
    return 'works, and warns that settings reset when the page closes';
  });
  await page.context().close();
}

async function liveRun(browser) {
  const page = await newPage(browser);
  await page.goto(PAGE_URL);
  for (const [zip, state] of [['32801', 'Florida'], ['55401', 'Minnesota'], ['90012', 'California']]) {
    await check('live weather: Canton NY 13617 to ' + state + ' ' + zip + ' returns a verdict with reasons', async () => {
      const t = await checkOne(page, zip, 45);
      must(/HOLD|SHIP GROUND|SHIP PRIORITY|TOO EARLY/.test(t), 'no verdict: ' + t.slice(0, 200));
      has(t, 'about zone'); has(t, 'Forecast fetched');
      const head = (await page.innerText('#results .card .band')).replace(/\s+/g, ' ');
      const why = (await page.innerText('#results .card .why')).replace(/\s+/g, ' ');
      const trip = (await page.innerText('#results .card .trip')).replace(/\s+/g, ' ');
      const stamp = (await page.innerText('#results .card .stamp')).replace(/\s+/g, ' ');
      return head + ' / ' + why + ' ' + trip + ' / ' + stamp;
    });
  }
  await check('live weather: "Test weather connection" works', async () => {
    await openPanel(page, 'setPanel');
    await page.click('#testBtn');
    await page.waitForFunction(() => /It works|did not work/.test(document.getElementById('testResult').textContent), null, { timeout: 60000 });
    const t = await page.innerText('#testResult');
    has(t, 'It works');
    return t;
  });
  await page.context().close();
}

(async () => {
  const launch = {};
  if (process.env.PROXY) launch.proxy = { server: process.env.PROXY };
  const browser = await chromium.launch(launch);
  try {
    if (LIVE) await liveRun(browser);
    else { await fixtureRun(browser); await offlineRun(browser); }
    await check('the page contacted no host other than api.weather.gov', async () => {
      const list = Array.from(hosts).sort();
      const other = list.filter(h => h !== 'api.weather.gov' && h !== 'file (the page itself)' && h !== 'data (inline)' && h !== 'blocked.test');
      must(other.length === 0, 'other hosts: ' + other.join(', '));
      return 'hosts seen: ' + list.filter(h => h !== 'blocked.test').join(', ');
    });
    await check('no script errors during the whole run', async () => { must(pageErrors.length === 0, pageErrors.join('; ')); return 'none'; });
  } finally {
    await browser.close();
  }
  const passed = results.filter(r => r.ok).length, failed = results.length - passed;
  console.log('\n' + passed + ' passed, ' + failed + ' failed, ' + results.length + ' total');

  const title = LIVE ? 'Browser checks against the live weather service' : 'Browser checks with saved forecasts, and with the network off';
  const begin = '<!-- ' + (LIVE ? 'LIVE' : 'FIXTURE') + '-BEGIN -->', end = '<!-- ' + (LIVE ? 'LIVE' : 'FIXTURE') + '-END -->';
  let md = begin + '\n\n## ' + title + '\n\n**' + passed + ' passed, ' + failed + ' failed** (' + results.length + ' total). ';
  md += 'Run on ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC in headless Chromium at phone size (390 by 844)';
  md += LIVE ? ', real requests to api.weather.gov.\n\n' : ', clock fixed at 5:40 PM Eastern on Sat Nov 28, 2026 to match the saved forecasts.\n\n';
  md += '| Result | Check | What came back |\n|---|---|---|\n';
  for (const r of results) md += '| ' + (r.ok ? 'PASS' : '**FAIL**') + ' | ' + r.name.replace(/\|/g, '/') + ' | ' + r.saw.replace(/\|/g, '/').replace(/\s+/g, ' ') + ' |\n';
  md += '\n' + end + '\n';
  const file = path.join(ROOT, 'TEST-RESULTS.md');
  let text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '# Ship or Hold: test results\n';
  const marker = '\n<!-- BROWSER-CHECKS -->\n';
  if (text.indexOf(marker) === -1) text += marker;
  const a = text.indexOf(begin), b = text.indexOf(end);
  if (a !== -1 && b !== -1) text = text.slice(0, a) + md.trimEnd() + text.slice(b + end.length);
  else text += '\n' + md;
  fs.writeFileSync(file, text);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
