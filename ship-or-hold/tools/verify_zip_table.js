#!/usr/bin/env node
/* Checks the ZIP table packed inside ship-or-hold.html against the Census Gazetteer file it was built from.

   Usage:  node tools/verify_zip_table.js <gazetteer.txt>

   Every ZIP in the Census file must come back from the page's own lookup, within the
   rounding of two decimal places, and the page must hold no ZIPs the Census file lacks. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const gaz = process.argv[2];
if (!gaz) { console.error('Give the path to the Gazetteer text file.'); process.exit(2); }
const html = fs.readFileSync(path.join(__dirname, '..', 'ship-or-hold.html'), 'utf8');
function block(id) { return new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>').exec(html)[1]; }
const ctx = { console };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(block('logic'), ctx);
vm.runInContext(block('zipdata') + '\nglobalThis.ZIP_PACKED = ZIP_PACKED;', ctx);
const S = ctx.ShipOrHold, table = S.decodeZipTable(ctx.ZIP_PACKED);

const lines = fs.readFileSync(gaz, 'utf8').split(/\r?\n/).filter(Boolean);
const sep = lines[0].indexOf('|') !== -1 ? '|' : '\t';
const cols = lines[0].split(sep).map(c => c.trim());
const iz = cols.indexOf('GEOID'), ila = cols.indexOf('INTPTLAT'), ilo = cols.indexOf('INTPTLONG');
let checked = 0, bad = 0, worst = 0;
const inSource = new Set();
for (const line of lines.slice(1)) {
  const a = line.split(sep).map(c => c.trim());
  const zip = a[iz], lat = Number(a[ila]), lon = Number(a[ilo]);
  inSource.add(zip);
  const got = S.lookupZip(table, zip);
  checked += 1;
  if (!got || got.approx) { bad += 1; if (bad < 10) console.log('missing from the page:', zip); continue; }
  const off = Math.max(Math.abs(got.lat - lat), Math.abs(got.lon - lon));
  if (off > worst) worst = off;
  if (off > 0.005 + 1e-9) { bad += 1; if (bad < 10) console.log('wrong location:', zip, got, lat, lon); }
}
let extra = 0;
for (let n = 0; n < 100000; n++) {
  if (table.index[n] >= 0) { const z = String(n).padStart(5, '0'); if (!inSource.has(z)) { extra += 1; if (extra < 10) console.log('in the page but not in the Census file:', z); } }
}
console.log('Census ZIPs checked: ' + checked + '. Wrong or missing: ' + bad + '. Extra in the page: ' + extra + '. Largest rounding difference: ' + worst.toFixed(4) + ' degrees.');
console.log('Packed table size: ' + ctx.ZIP_PACKED.length + ' characters for ' + table.count + ' ZIPs.');
process.exit(bad || extra ? 1 : 0);
