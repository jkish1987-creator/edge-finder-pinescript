# Ship or Hold: test results

Decision function tests: **93 passed, 0 failed** (93 total).

- Run on: 2026-11-28 23:21 UTC, Node v22.23.5
- Code under test: the `logic` script block inside `ship-or-hold.html`, loaded directly from that file
- Fixtures: real api.weather.gov responses saved 2026-11-28T22:37:35+00:00 for ZIPs 13617, 23219, 32801, 33037, 33070, 55401, 60601, 90012
- "Set to" in a test name means a real saved response with only its temperature numbers overwritten. "Real forecast" means the saved response untouched.
- Run it yourself: `node tests/run-tests.js`


## Setup

| Result | Test | What came back |
|---|---|---|
| PASS | ZIP table decodes from the page: 33,791 ZIPs | 33791 ZIPs |
| PASS | fixtures are real responses with 14 periods each, starting on the day the tests are pinned to | saved 2026-11-28T22:37:35+00:00 |
| PASS | distances give the zones the tests rely on | Richmond 4, Chicago 5, Orlando 6, Minneapolis 5, Los Angeles 8 |

## Threshold 50 (Ground, no extras)

| Result | Test | What came back |
|---|---|---|
| PASS | both ends set to 50: Ground Advantage, no extras | Ship Ground Advantage (50°F night, origin) |
| PASS | both ends set to 49: Ground Advantage with insulation (about zone 4) | Ship Ground Advantage with insulation (49°F night, origin) |
| PASS | only one end at 49 still counts: origin 49, buyer 70 | Ship Ground Advantage with insulation (49°F night, origin) |

## Threshold 40 (Ground with insulation)

| Result | Test | What came back |
|---|---|---|
| PASS | both ends set to 40, about zone 4: Ground Advantage with insulation | Ship Ground Advantage with insulation (40°F night, origin) |
| PASS | both ends set to 39, about zone 4: Ground is out, Priority Mail with a heat pack | Ship Priority Mail with a heat pack (39°F night, origin) |

## Zone 4 against zone 5

| Result | Test | What came back |
|---|---|---|
| PASS | lows set to 45, about zone 4 (Richmond): Ground Advantage with insulation | Ship Ground Advantage with insulation (45°F night, origin) |
| PASS | lows set to 45, about zone 5 (Chicago): Ground is out, Priority Mail with a heat pack | Ship Priority Mail with a heat pack (45°F night, origin) |
| PASS | zone edges: 50, 150, 300, 600, 1,000, 1,400 and 1,800 miles | 600 miles is zone 4, 600.1 is zone 5 |

## Threshold 50 (Priority Mail heat pack)

| Result | Test | What came back |
|---|---|---|
| PASS | Ground trip hits 35 late, Priority trip set to 50: Priority Mail with insulation, no heat pack | Ship Priority Mail with insulation (50°F night, origin) |
| PASS | Ground trip hits 35 late, Priority trip set to 49: Priority Mail with a heat pack | Ship Priority Mail with a heat pack (49°F night, origin) |

## Threshold 32 (hold)

| Result | Test | What came back |
|---|---|---|
| PASS | both ends set to 32: Priority Mail with a heat pack | Ship Priority Mail with a heat pack (32°F night, origin) |
| PASS | both ends set to 31: Hold | Hold (31°F night, origin) |
| PASS | set to 31 with buyer accepts winter risk: ships at buyer's risk | Ship Priority Mail with a heat pack, at buyer's risk (31°F night, origin) |

## Threshold 20 (buyer accepts winter risk)

| Result | Test | What came back |
|---|---|---|
| PASS | set to 20 with buyer accepts winter risk: Priority Mail with a heat pack, at buyer's risk | Ship Priority Mail with a heat pack, at buyer's risk (20°F night, origin) |
| PASS | set to 19 with buyer accepts winter risk: Hold | Hold (19°F night, origin) |
| PASS | set to 20 without the checkbox: Hold, with a note that it could ship at buyer's risk | Hold (20°F night, origin) |
| PASS | set to 19 without the checkbox: Hold, and no such note | Hold (19°F night, origin) |

## Order value $60

| Result | Test | What came back |
|---|---|---|
| PASS | $59.99, warm forecast: stays Ground Advantage | Ship Ground Advantage (55°F night, origin) |
| PASS | $60.00, warm forecast: Priority Mail, same extras (none) | Ship Priority Mail (55°F night, origin) |
| PASS | $60.00, lows set to 45, about zone 4: Priority Mail with insulation (same extras) | Ship Priority Mail with insulation (45°F night, origin) |
| PASS | $500 order, lows set to 25: still a Hold | Hold (25°F night, origin) |
| PASS | no order value entered: Ground verdict stands, with a note | Ship Ground Advantage (55°F night, origin) |

## Each day of the week

| Result | Test | What came back |
|---|---|---|
| PASS | Sunday 2026-11-29 moves to 2026-11-30 | For shipping Monday, Nov 30 / You picked Sunday, Nov 29, which is not one of your ship days. This answer is for Monday, Nov 30, the next day you ship. |
| PASS | Monday 2026-11-30 stays | For shipping Monday, Nov 30 |
| PASS | Tuesday 2026-12-01 stays | For shipping Tuesday, Dec 1 |
| PASS | Wednesday 2026-12-02 stays | For shipping Wednesday, Dec 2 |
| PASS | Thursday 2026-12-03 moves to 2026-12-07 | For shipping Monday, Dec 7 / You picked Thursday, Dec 3, which is not one of your ship days. This answer is for Monday, Dec 7, the next day you ship. |
| PASS | Friday 2026-12-04 moves to 2026-12-07 | For shipping Monday, Dec 7 / You picked Friday, Dec 4, which is not one of your ship days. This answer is for Monday, Dec 7, the next day you ship. |
| PASS | Saturday 2026-12-05 moves to 2026-12-07 | For shipping Monday, Dec 7 / You picked Saturday, Dec 5, which is not one of your ship days. This answer is for Monday, Dec 7, the next day you ship. |
| PASS | a date that has already passed moves to the next ship day | You picked Friday, Nov 27, which has already passed. This answer is for Monday, Nov 30, the next day you ship. |
| PASS | with ship days set to Monday through Friday, Thursday stays | For shipping Thursday, Dec 3 |

## Holidays

| Result | Test | What came back |
|---|---|---|
| PASS | holiday list matches the list USPS publishes for late 2026 and all of 2027 | 14 holidays, including Sat Jun 19, Mon Jul 5 and Sat Dec 25, 2027 |
| PASS | Friday Jun 18 and Friday Dec 24, 2027 are normal days (USPS says so) | both are delivery days |
| PASS | shipping on a holiday (Mon Jan 18, 2027, Martin Luther King Jr. Day) moves to Tuesday | You picked Monday, Jan 18, which is a postal holiday (Martin Luther King Jr. Day). This answer is for Tuesday, Jan 19, the next day you ship. |
| PASS | transit skips Christmas and Sunday: ship Wed Dec 23, 2026, about zone 4 | Ground arrives Mon Dec 28 (Thu, Sat, Mon), Priority arrives Sat Dec 26 (Thu, Sat) |
| PASS | counting delivery days around Thanksgiving 2026 and a Sunday | Wed Nov 25 plus 2 days is Sat Nov 28; Sat plus 1 is Mon |

## Transit days by zone

| Result | Test | What came back |
|---|---|---|
| PASS | Ground Advantage and Priority Mail days for zones 1 to 8 | Ground 2,2,3,3,4,4,5,5 and Priority 2,2,2,2,2,3,3,3 |
| PASS | Monday ship, about zone 5: Ground arrives Friday, Priority arrives Wednesday, each plus one spare day | The buyer is about zone 5, roughly 650 miles away, so Ground Advantage should arrive Friday, Dec 4. |
| PASS | a Saturday estimate plus the spare day runs to Monday (Wed ship, about zone 4, Ground) | arrives Sat Dec 5, or Mon Dec 7 if late |

## Forecast that stops short

| Result | Test | What came back |
|---|---|---|
| PASS | real forecast, ship date beyond its reach (Mon Dec 7): Too early to tell, with a date to check again | Too early to tell / Check again on Friday, Dec 4. A sooner day that passes: Wednesday, Dec 2 (Priority Mail with a heat pack and insulation). |
| PASS | real forecast covers the ship date but not the whole trip (Wed Dec 2 to Orlando): judged on what it has, and says which nights are missing | Ship Priority Mail with a heat pack (34°F night, origin) / The forecast does not reach the nights of Sat Dec 5 and Sun Dec 6 yet. This answer uses the nights it does cover. Check again on Monday, Nov 30. |
| PASS | real forecast cut to its first 4 periods: Monday is out of reach, Too early to tell | Too early to tell |
| PASS | one end shorter than the other: missing nights are listed, answer uses the rest | Ship Priority Mail with a heat pack (45°F night, origin) |
| PASS | no forecast at all for one end: says so instead of guessing | No forecast |

## Missing ZIP

| Result | Test | What came back |
|---|---|---|
| PASS | 32802 (a PO box ZIP) is not in the table: falls back to the average of the 328 ZIPs and says approximate | average of 34 ZIPs at 28.51, -81.32 / ZIP 32802 is not in the ZIP table, which is common for PO box ZIPs. Its location is the average of the other ZIPs that start with 328, so the zone and the weather are approximate. |
| PASS | a ZIP with nothing sharing its first three digits (00501, 09012) is reported as unknown | both return nothing, and the page asks for a different ZIP |
| PASS | exact ZIPs come back to two decimals of the Census point | 13617, 32801, 55401, 90012, 96910, 99501, 00601 |
| PASS | ZIP input forms: ZIP+4 is accepted, short or wrong text is not | 32801-1234 reads as 32801 |
| PASS | weather taken from a nearby ZIP is stated in the notes | The weather service has no forecast for the center of ZIP 33037, so the weather at the buyer's end comes from nearby ZIP 33070, about 17 miles away. |

## Real forecasts, saved 2026-11-28

| Result | Test | What came back |
|---|---|---|
| PASS | real forecast: Canton to Orlando, FL, ship Mon Nov 30: Hold (23 at Canton Monday night), next passing day Wed Dec 2 | Hold (23°F night, origin) / The coldest it gets on a Priority Mail trip is 23°F on the night of Monday, Nov 30, at your end (Canton, NY). That is under 32°F, which is too cold to ship even with a heat pack. Next ship day that passes: Wednesday, Dec 2 (Priority Mail with a heat pack and insulation). The forecast does not cover that whole trip yet, so check again on Monday, Nov 30. |
| PASS | real forecast: Canton to Minneapolis, MN, ship Mon Nov 30: Hold, and no later day in the forecast passes | Hold (23°F night, origin) / No ship day in this forecast passes. Check again on Thursday, Dec 3. |
| PASS | real forecast: Canton to Los Angeles, CA, ship Mon Nov 30: Hold | Hold (23°F night, origin) / Next ship day that passes: Wednesday, Dec 2 (Priority Mail with a heat pack and insulation). The forecast does not cover that whole trip yet, so check again on Monday, Nov 30. |
| PASS | real forecast: Canton to Orlando, ship Wed Dec 2: Priority Mail with a heat pack (34 at Canton) | Ship Priority Mail with a heat pack (34°F night, origin) / The buyer is about zone 6, roughly 1,160 miles away, so Priority Mail should arrive Saturday, Dec 5. |
| PASS | real forecast: Canton to Minneapolis, ship Wed Dec 2: Hold (27 at Minneapolis Friday night) | Hold (27°F night, dest) / The coldest it gets on a Priority Mail trip is 27°F on the night of Friday, Dec 4, at the buyer's end (Minneapolis, MN). |
| PASS | real forecast: with buyer accepts winter risk, Monday to Orlando ships at buyer's risk (23 is not under 20) | Ship Priority Mail with a heat pack, at buyer's risk (23°F night, origin) |

## Reading the forecast

| Result | Test | What came back |
|---|---|---|
| PASS | each night is filed under the date it begins (Monday night is Nov 30) | Mon night 23, Tue night 26, Mon high 48; nights Nov 28 to Dec 4 |
| PASS | an "Overnight" period after midnight belongs to the night before, so it never counts as tonight | filed under Sat Nov 28 |
| PASS | the newer temperature format (a value with a unit, in Celsius) reads the same | same lows as the plain format |
| PASS | plain Celsius numbers are converted | 0 C reads as 32 F |
| PASS | junk in place of a forecast is refused, not guessed at | returns nothing |
| PASS | coordinates are sent with at most four decimals and no trailing zeros | 44.58, -75.14 |

## Coldest point

| Result | Test | What came back |
|---|---|---|
| PASS | the coldest night at either end is the one that counts, and the answer names it | Ship Priority Mail with a heat pack (33°F night, origin) / The coldest it gets on a Priority Mail trip is 33°F on the night of Tuesday, Dec 1, at your end (Canton, NY). |
| PASS | the night before the ship date does not count | Ship Ground Advantage (55°F night, origin) |
| PASS | a night after the last day the box could arrive does not count | Ship Ground Advantage (55°F night, origin) |
| PASS | a daytime high colder than every night is used (cold front on the last day) | Hold (25°F day, dest) / The coldest it gets on a Priority Mail trip is 25°F, the daytime high on Thursday, Dec 3, at the buyer's end (Richmond, VA). |

## Heat warning at 90

| Result | Test | What came back |
|---|---|---|
| PASS | highs set to 90: heat warning, still a ship | Ship Ground Advantage (60°F night, origin) / It reaches 90°F on Monday, Nov 30, at your end (Canton, NY). Ship on a Monday or Tuesday, leave out any heat pack, and think about Priority Mail so the box spends less time in the heat. |
| PASS | highs set to 89: no heat warning | Ship Ground Advantage (60°F night, origin) |
| PASS | heat warning on a heat pack order: the heat pack is left out and the packing line says so | Ship Priority Mail with insulation (45°F night, origin) / The plant with insulation around it. Leave the heat pack out because of the heat on this trip. |
| PASS | heat warning on a Wednesday says it is late in the week | ok |
| PASS | a hold stays a hold in heat, with no heat warning | Hold (25°F night, origin) |

## Lows typed in by hand

| Result | Test | What came back |
|---|---|---|
| PASS | typed lows 28 and 60: Hold | Hold (28°F night, origin) / Check again when the forecast warms up. |
| PASS | typed lows 45 and 60, about zone 4: Ground Advantage with insulation | Ship Ground Advantage with insulation (45°F night, origin) |
| PASS | typed lows 45 and 60, about zone 5: Priority Mail with a heat pack | Ship Priority Mail with a heat pack (45°F night, origin) |
| PASS | typed low for the buyer only, real forecast at the origin | Ship Priority Mail with a heat pack (34°F night, origin) |
| PASS | typed hottest day of 95: heat warning | Ship Ground Advantage (60°F night, origin) |
| PASS | an empty typed low is refused | No forecast |

## Settings change the answer

| Result | Test | What came back |
|---|---|---|
| PASS | hold line lowered to 25: a 28 degree night ships with a heat pack | Ship Priority Mail with a heat pack (28°F night, origin) |
| PASS | Ground with insulation allowed out to zone 5: 45 degrees to Chicago goes Ground | Ship Ground Advantage with insulation (45°F night, origin) |
| PASS | value upgrade moved to $40: a $45 order goes Priority Mail | Ship Priority Mail (60°F night, origin) |
| PASS | no spare day: the trip ends on the estimate | last day Fri Dec 4 |
| PASS | a 96-hour heat pack setting shows in the packing line | The plant with insulation around it, and one 96-hour heat pack taped inside the lid, wrapped in paper, never touching the plant. |
| PASS | numbers out of order are reported, not saved | The hold temperature (45°F) cannot be higher than the Ground with insulation temperature (40°F). |
| PASS | bad or missing stored settings fall back to the defaults | defaults used |
| PASS | the rules text is written from the settings | hold line, ship days and value all follow the settings |

## Off the mainland

| Result | Test | What came back |
|---|---|---|
| PASS | Honolulu gets a warning that Ground Advantage can take a week or more | Ship Ground Advantage (65°F night, origin) |

## Batch lines

| Result | Test | What came back |
|---|---|---|
| PASS | lines are read as ZIP, value, label, with an optional risk word | 6 rows; the header line is skipped; "6510" reads as 06510; a bad line is kept and flagged |
| PASS | holds sort first, then too early, then heat pack orders, then the rest | Hold, Too early, Priority with heat pack, Priority, Ground |

## Random orders

| Result | Test | What came back |
|---|---|---|
| PASS | 5,000 random orders (any ZIP, any weather, any date in 2026 to 2028, typed or fetched): no crash, no nonsense, rules hold | GROUND 130, HOLD 1523, PRIORITY 488, TOO_EARLY 2859 |

## Wording

| Result | Test | What came back |
|---|---|---|
| PASS | every answer names the low, where, which night, about which zone and the arrival day | The coldest it gets on a Priority Mail trip is 34°F on the night of Wednesday, Dec 2, at your end (Canton, NY). That is under 50°F, so it needs a heat pack. The buyer is about zone 6, roughly 1,160 miles away, so Priority Mail should arrive Saturday, Dec 5. |
| PASS | no em dashes or en dashes in any text the rules produce | 730 pieces of text checked |

<!-- BROWSER-CHECKS -->

<!-- FIXTURE-BEGIN -->

## Browser checks with saved forecasts, and with the network off

**36 passed, 0 failed** (36 total). Run on 2026-11-28 23:21 UTC in headless Chromium at phone size (390 by 844), clock fixed at 5:40 PM Eastern on Sat Nov 28, 2026 to match the saved forecasts.

| Result | Check | What came back |
|---|---|---|
| PASS | page opens with no script errors, and the default ship date is the next ship day (Mon Nov 30) | default ship date 2026-11-30 |
| PASS | one order, Orlando FL 32801, $45, Monday: Hold with the numbers, the next passing day, and the marketplace reminder | Hold, 23°F Monday night at Canton, next day Wed Dec 2 |
| PASS | the verdict has an icon and words, not color alone | icon plus the word HOLD |
| PASS | same order on Wednesday: Ship Priority + heat pack, with the packing line and the nights not forecast yet | Priority Mail with a heat pack, arrives Sat Dec 5 |
| PASS | buyer accepts winter risk on Monday: ships with the tag "At buyer's risk" | tag shown |
| PASS | Minneapolis MN 55401 and Los Angeles CA 90012 on Monday both return a verdict with reasons | MN: Hold, about zone 5. CA: Hold, about zone 8 |
| PASS | picking a Thursday moves to the next ship day and says so; beyond the forecast it says Too early to tell | moved to Mon Dec 7, check again Thu Dec 3 |
| PASS | a $59.99 order ships Ground and a $60 order ships Priority Mail (origin set to the Florida Keys for this check, so both ends are warm) | $59.99 Ground Advantage, $60 Priority Mail |
| PASS | a ZIP that is not in the table, and a bad order value, get a plain message instead of an answer | messages shown |
| PASS | a ZIP whose center has no forecast (Key Largo 33037) uses the nearest ZIP that does, and says so | used ZIP 33070 |
| PASS | batch: seven lines give one row each, holds first, with a heat pack count | 7 lines read For shipping Wednesday, Dec 2. Holds are listed first. 1 hold 4 to ship 4 heat packs needed 1 waiting for a low 1 line to fix |
| PASS | batch: typing a low for the ZIP with no forecast gives that order an answer too | 7 lines read For shipping Wednesday, Dec 2. Holds are listed first. 1 hold 5 to ship 5 heat packs needed 1 line to fix |
| PASS | batch: a row opens to show the full reasons | row opened |
| PASS | settings: lowering the hold line to 20 changes Monday to Orlando from Hold to a heat pack shipment, and it is saved on the device | saved, kept after reload, and the rules text now says "Under 20°F: hold" |
| PASS | settings: numbers out of order are refused with a plain message | The hold temperature (60°F) cannot be higher than the Ground with insulation temperature (40°F). The hold temperature (60°F) cannot be higher than the heat pack temperature (50°F). |
| PASS | settings: reset to defaults takes two taps and puts the hold line back to 32 | back to 32 |
| PASS | settings: "Test weather connection" reports success in plain words | It works. The weather service answered in 0.0 seconds with a forecast for Canton, NY that runs through Friday, Dec 4. |
| PASS | changing the origin ZIP changes the answer (Tavernier FL to Orlando ships Ground on Monday) | Ship Ground from 33070 |
| PASS | "How this decides" is written from the current settings | ship days, zones, transit days and every threshold appear |
| PASS | the footer states the limits | all four limits and the privacy line are there |
| PASS | no sideways scrolling at 320, 390 and 768 pixels wide | 320px ok, 390px ok, 768px ok |
| PASS | tap targets are at least 44 pixels tall | all visible controls pass |
| PASS | two failed requests (503) are retried after a short wait and the answer still arrives | 6 requests made for 4 needed |
| PASS | dark theme: the page follows the phone setting and the answer still reads | dark background rgb(14, 20, 17) |
| PASS | network off: instead of an error the page asks for the lows at each end | manual entry offered after 4 failed tries |
| PASS | network off: typed lows of 28 and 60 give Hold, marked as typed in | Hold from typed lows |
| PASS | network off: typed lows of 45 and 60 give Priority Mail with a heat pack (about zone 6) | Ship Priority + heat pack from typed lows |
| PASS | network off: blank or nonsense lows are refused with a plain message | message shown |
| PASS | network off: batch asks for your end once and each buyer ZIP once, then answers every line | 3 lines read For shipping Monday, Nov 30. Holds are listed first. 1 hold 2 to ship 0 heat packs needed |
| PASS | network off: "Test weather connection" says so in plain words | It did not work. The weather service could not be reached. It may be down for a moment, or something on this network may be in the way. Try again in a minute. Typing the lows in by hand still works. |
| PASS | device offline (airplane mode): manual entry appears at once and says the device is offline | manual entry in 0.6 seconds, then Ship Priority + heat pack from typed lows 41 and 52 |
| PASS | a weather service that hangs: within a few seconds the page offers typing the lows in by hand | offered after 4.4 seconds |
| PASS | a host that blocks outside requests: manual entry appears at once, with the reason | manual entry in 0.3 seconds |
| PASS | storage blocked: the page still works on the defaults and says settings will not be kept | works, and warns that settings reset when the page closes |
| PASS | the page contacted no host other than api.weather.gov | hosts seen: api.weather.gov, file (the page itself) |
| PASS | no script errors during the whole run | none |

<!-- FIXTURE-END -->

<!-- LIVE-BEGIN -->

## Browser checks against the live weather service

**6 passed, 0 failed** (6 total). Run on 2026-11-28 23:21 UTC in headless Chromium at phone size (390 by 844), real requests to api.weather.gov.

| Result | Check | What came back |
|---|---|---|
| PASS | live weather: Canton NY 13617 to Florida 32801 returns a verdict with reasons | FOR SHIPPING MONDAY, NOV 30 HOLD Too cold to ship / The coldest it gets on a Priority Mail trip is 23°F on the night of Monday, Nov 30, at your end (Canton, NY). That is under 32°F, which is too cold to ship even with a heat pack. The buyer is about zone 6, roughly 1,160 miles away. / Buyer ZIP 32801. Forecast fetched 6:21 PM today. |
| PASS | live weather: Canton NY 13617 to Minnesota 55401 returns a verdict with reasons | FOR SHIPPING MONDAY, NOV 30 HOLD Too cold to ship / The coldest it gets on a Priority Mail trip is 23°F on the night of Monday, Nov 30, at your end (Canton, NY). That is under 32°F, which is too cold to ship even with a heat pack. The buyer is about zone 5, roughly 890 miles away. / Buyer ZIP 55401. Forecast fetched 6:21 PM today. |
| PASS | live weather: Canton NY 13617 to California 90012 returns a verdict with reasons | FOR SHIPPING MONDAY, NOV 30 HOLD Too cold to ship / The coldest it gets on a Priority Mail trip is 23°F on the night of Monday, Nov 30, at your end (Canton, NY). That is under 32°F, which is too cold to ship even with a heat pack. The buyer is about zone 8, roughly 2,380 miles away. / Buyer ZIP 90012. Forecast fetched 6:21 PM today. |
| PASS | live weather: "Test weather connection" works | It works. The weather service answered in 0.2 seconds with a forecast for Canton, NY that runs through Friday, Dec 4. |
| PASS | the page contacted no host other than api.weather.gov | hosts seen: api.weather.gov, file (the page itself) |
| PASS | no script errors during the whole run | none |

<!-- LIVE-END -->

<!-- OTHER-BEGIN -->

## Other checks

Run on 2026-11-28 23:19 UTC.

| Result | Check | What came back |
|---|---|---|
| PASS | ZIP table inside the page against the full Census file (`node tools/verify_zip_table.js <gazetteer file>`) | Census ZIPs checked: 33791. Wrong or missing: 0. Extra in the page: 0. Largest rounding difference: 0.0050 degrees. Packed table size: 97575 characters for 33791 ZIPs. |
| PASS | Search of `ship-or-hold.html` for addresses: every `scheme://` string in the file | One, used once: `https://api.weather.gov`. Nothing else, and nothing hidden in the packed ZIP string. |
| PASS | Search of `ship-or-hold.html` for anything that can make a request | One `fetch(` call (the weather request). No script, image, frame, stylesheet or font loaded from anywhere: XMLHttpRequest 0, WebSocket 0, sendBeacon 0, EventSource 0, script src 0, img 0, iframe 0, url( in styles 0, @import 0. The two page icons are inline images inside the file. |
| PASS | Em dashes and en dashes in `ship-or-hold.html` and `README-JEN.md` | None in either file. |
| PASS | The artifact copy, wrapped the way a Claude artifact wraps a page and with all outside requests blocked | Opens with no errors in light and dark, offers manual entry in under a second with the reason, and typed lows give an answer. |
| INFO | File size | `ship-or-hold.html` is 241,443 bytes. The packed ZIP table is 97,575 characters of that, for 33,791 ZIPs. |

<!-- OTHER-END -->
