# Ship or Hold: notes for Joe

Build notes, kept short. Jen's guide is `README-JEN.md`.

## What is in this folder

| File | What it is |
|---|---|
| `ship-or-hold.html` | The page. One self-contained file. This is the one to host. |
| `README-JEN.md` | The one-page guide for Jen. |
| `TEST-RESULTS.md` | Results of the last test runs. |
| `tests/run-tests.js` | Tests of the decision function. Needs only Node. |
| `tests/browser-check.js` | Checks of the whole page in a headless browser. Needs Playwright. |
| `tests/fixtures/` | Real api.weather.gov responses saved 2026-11-28, plus `manifest.json`. |
| `tools/build_zip_table.py` | Rebuilds the packed ZIP table inside the page from a Census Gazetteer file. |
| `tools/verify_zip_table.js` | Checks the packed table against that Census file, ZIP by ZIP. |
| `tools/save_fixtures.py` | Saves fresh fixtures. The test dates are pinned to Nov 28, 2026, so they need updating if you do. |
| `tools/make_artifact_copy.py` | Makes the copy of the page that a Claude artifact expects. |

## Host it on Netlify

Put `ship-or-hold.html` in an empty folder and drag the folder onto Netlify. Rename the file to `index.html` first if you want it to open at the site's front address. Nothing else is needed. The page also works opened straight from a phone's or computer's files.

## Run the live check yourself

1. Open the hosted page.
2. Open Settings and tap **Test weather connection**. It should say "It works" and name Canton, NY.
3. Check ZIP 32801, then 55401, then 90012, with any order value. Each should give an answer with a line that starts "Forecast fetched".

## Commands

```
node tests/run-tests.js
node tests/browser-check.js           (saved forecasts, plus network-off checks)
node tests/browser-check.js --live    (the real weather service)
python3 tools/build_zip_table.py 2026_Gaz_zcta_national.txt ship-or-hold.html
node tools/verify_zip_table.js 2026_Gaz_zcta_national.txt
python3 tools/make_artifact_copy.py ship-or-hold.html artifact-copy.html
```

The browser checks need `npm install playwright` and `npx playwright install chromium`. The Census file is the ZCTA national file from the Gazetteer Files page on census.gov.

## The decision function

Inside the page, in the script block with `id="logic"`:

```
ShipOrHold.decide(order, originForecast, destForecast, settings)
```

- `order`: `{ today, shipDate, value, acceptsRisk, origin: { zip, lat, lon, approx, place }, dest: { the same } }`. Dates are `YYYY-MM-DD`.
- Each forecast is an api.weather.gov 12-hour forecast response as received, or `{ manual: true, low, high }` for lows typed by hand.
- `settings`: any subset of `ShipOrHold.DEFAULTS`. Missing keys use the defaults.
- It returns the verdict (`GROUND`, `PRIORITY`, `HOLD`, `TOO_EARLY`), the extras, the sentences shown on the page, and the numbers behind them. It reads no clock, no storage and no network.

## What the weather service docs and live checks confirmed

- Coordinates take at most four decimals. More than four gets a redirect to the rounded point. The page sends two decimals.
- A `points` lookup returns the `forecast` link. The page follows only links on api.weather.gov.
- Browser requests are allowed: responses carry `Access-Control-Allow-Origin: *`, including error responses.
- The forecast is 14 twelve-hour periods, about seven days.
- A request with no browser identity is refused. Browsers always send one, so the page adds nothing.
- Only the `API-Key` and `User-Agent` request headers are allowed from a browser, so the page sends no extra headers at all.
- A few ZIP centers sit over water, where there is no forecast (Key Largo 33037 is one). The page then uses the nearest ZIP that has one and says so.

## Choices I made that you may want to change

1. The spare day is a delivery day. A box due Saturday that runs late arrives Monday, so its trip runs through Sunday night.
2. The nights that count run from the ship date up to the last day the box might arrive. The night after that last day does not count.
3. A daytime high is used in place of a night low only when it is colder than every night on the trip.
4. A postal holiday is not a ship day, even if it falls on one of the chosen weekdays.
5. Today counts as a ship day until midnight. There is no cutoff hour.
6. A heat warning removes the heat pack from the packing line, as the brief says, even when the cold called for one. The warning says so.
7. ZIP centers are stored to two decimals, about a third of a mile, which is smaller than one square of the weather grid.
8. An order with no value typed in skips the $60 check and says so.
9. In batch mode, adding the word `risk` at the end of a line marks that buyer as accepting winter risk.
10. Alaska, Hawaii and island ZIPs get a warning that Ground Advantage can take a week or more. It does not change the verdict.
