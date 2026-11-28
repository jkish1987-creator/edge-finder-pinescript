#!/usr/bin/env python3
"""Save real api.weather.gov responses as test fixtures.

Usage:  python3 save_fixtures.py <gazetteer.txt> <output folder> ZIP [ZIP ...]

For each ZIP it saves the "points" lookup and the 12-hour forecast it links to,
exactly as the weather service returned them, plus a manifest with the fetch time.
Coordinates are rounded to two decimals, the same as the table inside the page.
"""
import json, sys, time, datetime, urllib.request, urllib.error

UA = "ship-or-hold-checker-tests"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/geo+json"})
    last = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            if e.code in (400, 404):
                return e.code, body
            last = (e.code, body)
        except Exception as e:  # network trouble: try again
            last = (0, str(e))
        time.sleep(1.5 * (attempt + 1))
    return last


def fmt(v):
    s = ("%.2f" % v).rstrip("0").rstrip(".")
    return s


def main():
    gaz, out = sys.argv[1], sys.argv[2]
    wanted = sys.argv[3:]
    coords = {}
    with open(gaz, encoding="utf-8") as f:
        header = f.readline().strip()
        sep = "|" if "|" in header else "\t"
        cols = [c.strip() for c in header.split(sep)]
        iz, ila, ilo = cols.index("GEOID"), cols.index("INTPTLAT"), cols.index("INTPTLONG")
        for line in f:
            a = line.rstrip("\n").split(sep)
            if a[iz] in wanted:
                coords[a[iz]] = (round(float(a[ila]), 2), round(float(a[ilo]), 2))
    manifest = {"savedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), "zips": {}}
    for z in wanted:
        lat, lon = coords[z]
        purl = "https://api.weather.gov/points/%s,%s" % (fmt(lat), fmt(lon))
        ps, pbody = get(purl)
        open("%s/points-%s.json" % (out, z), "w", encoding="utf-8").write(pbody)
        entry = {"lat": lat, "lon": lon, "pointsUrl": purl, "pointsStatus": ps}
        if ps == 200:
            props = json.loads(pbody)["properties"]
            furl = props["forecast"]
            fs, fbody = get(furl)
            open("%s/forecast-%s.json" % (out, z), "w", encoding="utf-8").write(fbody)
            rl = (props.get("relativeLocation") or {}).get("properties") or {}
            entry.update({"forecastUrl": furl, "forecastStatus": fs, "place": "%s, %s" % (rl.get("city"), rl.get("state")),
                          "timeZone": props.get("timeZone")})
        manifest["zips"][z] = entry
        print(z, entry)
        time.sleep(0.3)
    json.dump(manifest, open("%s/manifest.json" % out, "w", encoding="utf-8"), indent=1)


if __name__ == "__main__":
    main()
