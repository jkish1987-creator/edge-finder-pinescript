#!/usr/bin/env python3
"""Pack the Census ZCTA Gazetteer into the compact ZIP table used by ship-or-hold.html.

Source file (public domain, U.S. Census Bureau):
  https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_zcta_national.zip
  Columns used: GEOID (the 5-digit ZIP Code Tabulation Area), INTPTLAT, INTPTLONG.

Usage:
  python3 build_zip_table.py <gazetteer.txt> <ship-or-hold.html>      rewrite the table inside the page
  python3 build_zip_table.py <gazetteer.txt> --print                  print the packed string only

Format (one bit stream, most significant bit first, written as 32-bit words in base 85):
  8 bits   format version (1)
  4 bits   decimal places kept
  10 bits  number of 3-digit groups
  per 3-digit group:
    10 bits   the first three digits
    100 bits  which of the 100 ZIPs in the group exist
    22 bits   lowest latitude in the group, as (lat + 90) * 10^decimals
    23 bits   lowest longitude in the group, as (lon + 180) * 10^decimals
    5 bits    bits used per latitude offset
    5 bits    bits used per longitude offset
    then for each ZIP that exists, in order: latitude offset, longitude offset
"""
import sys, re, collections

DECIMALS = 2
# 85 printable characters that are safe inside a JavaScript string in an HTML page
# (no quotes, backslash, backtick, angle brackets or ampersand).
ALPHABET = ("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
            "!#$%()+,-.:;=?@[]^_{|}~")
assert len(ALPHABET) == 85 and len(set(ALPHABET)) == 85


def read_gazetteer(path):
    rows = []
    with open(path, encoding="utf-8") as f:
        header = f.readline().strip()
        sep = "|" if "|" in header else "\t"
        cols = [c.strip() for c in header.split(sep)]
        iz, ila, ilo = cols.index("GEOID"), cols.index("INTPTLAT"), cols.index("INTPTLONG")
        for line in f:
            a = [c.strip() for c in line.rstrip("\n").split(sep)]
            if len(a) <= max(iz, ila, ilo):
                continue
            z = a[iz]
            if not (len(z) == 5 and z.isdigit()):
                raise SystemExit("unexpected ZIP value: %r" % z)
            rows.append((z, float(a[ila]), float(a[ilo])))
    rows.sort()
    return rows


class Bits:
    def __init__(self):
        self.words, self.cur, self.n = [], 0, 0

    def put(self, value, width):
        if width == 0:
            return
        if value < 0 or value >= (1 << width):
            raise SystemExit("value %d does not fit in %d bits" % (value, width))
        for i in range(width - 1, -1, -1):
            self.cur = (self.cur << 1) | ((value >> i) & 1)
            self.n += 1
            if self.n == 32:
                self.words.append(self.cur)
                self.cur, self.n = 0, 0

    def finish(self):
        if self.n:
            self.words.append(self.cur << (32 - self.n))
            self.cur, self.n = 0, 0
        return self.words


def pack(rows, decimals=DECIMALS):
    m = 10 ** decimals
    groups = collections.OrderedDict()
    for z, la, lo in rows:
        groups.setdefault(z[:3], []).append((int(z[3:]), round((la + 90) * m), round((lo + 180) * m)))
    b = Bits()
    b.put(1, 8)
    b.put(decimals, 4)
    b.put(len(groups), 10)
    for z3, items in groups.items():
        las = [i[1] for i in items]
        los = [i[2] for i in items]
        la0, lo0 = min(las), min(los)
        wla, wlo = (max(las) - la0).bit_length(), (max(los) - lo0).bit_length()
        b.put(int(z3), 10)
        present = {i[0] for i in items}
        for k in range(100):
            b.put(1 if k in present else 0, 1)
        b.put(la0, 22)
        b.put(lo0, 23)
        b.put(wla, 5)
        b.put(wlo, 5)
        for _, la, lo in items:
            b.put(la - la0, wla)
            b.put(lo - lo0, wlo)
    out = []
    for w in b.finish():
        chars = []
        for _ in range(5):
            w, r = divmod(w, 85)
            chars.append(ALPHABET[r])
        out.append("".join(reversed(chars)))
    return "".join(out), len(groups)


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    rows = read_gazetteer(sys.argv[1])
    packed, ngroups = pack(rows)
    if sys.argv[2] == "--print":
        print(packed)
        return
    html_path = sys.argv[2]
    html = open(html_path, encoding="utf-8").read()
    pat = re.compile(r'(/\*ZIPDATA-START\*/)(.*?)(/\*ZIPDATA-END\*/)', re.S)
    if not pat.search(html):
        raise SystemExit("ZIPDATA markers not found in %s" % html_path)
    block = '"%s"' % packed
    html = pat.sub(lambda mo: mo.group(1) + block + mo.group(3), html, count=1)
    open(html_path, "w", encoding="utf-8").write(html)
    print("ZIPs: %d  groups: %d  decimals: %d  packed characters: %d" % (len(rows), ngroups, DECIMALS, len(packed)))


if __name__ == "__main__":
    main()
