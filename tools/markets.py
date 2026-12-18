#!/usr/bin/env python3
"""Build data/markets.json for the website's Markets panel (home strip and #markets).

Usage:
  python3 tools/markets.py                # (GitHub Action) fetch every series and rewrite data/markets.json
  python3 tools/markets.py --fixtures DIR # same, but read saved responses from DIR (for testing offline)

Only free official sources whose terms allow reuse; every figure carries its source and the date it refers to.
If one source fails, that figure keeps its last good value from the previous file and is marked "stale",
so one bad night never blanks the panel. Nothing is written unless at least half the figures are fresh.

"The week in markets" (stock-index weekly changes and three bullets) is written by the Research Desk in the
Society's Google Sheet. Set the repository variable MARKETS_NOTES_CSV to the sheet's "Publish to web → CSV" link;
the newest row marked Approved is published. Columns: "Week ending" (YYYY-MM-DD or DD/MM/YYYY), "Approved"
(yes/true/x), any number of "<Index name> %" columns, "Bullet 1", "Bullet 2", "Bullet 3".
"""
import csv, datetime as dt, io, json, os, re, sys, urllib.parse, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "data", "markets.json")
UA = {"User-Agent": "dereeafsociety.com markets panel (dc.afsoc@acg.edu)"}
TODAY = dt.date.today()
FIX = None  # fixtures directory for offline tests

SOURCES = {
    "ecbfx": ("ECB euro reference rates, via Frankfurter", "https://www.frankfurter.dev/"),
    "fred": ("FRED, Federal Reserve Bank of St. Louis", "https://fred.stlouisfed.org/"),
    "ecb": ("ECB Data Portal", "https://data.ecb.europa.eu/"),
    "estat": ("Eurostat", "https://ec.europa.eu/eurostat/"),
}


# ---------- fetching ----------
def get(url, name):
    if FIX:
        with open(os.path.join(FIX, name), encoding="utf-8") as f:
            return f.read()
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read().decode("utf-8-sig")


def num(s):
    try:
        v = float(str(s).strip())
        return v if v == v else None
    except ValueError:
        return None


def fred(series, months):
    start = (TODAY - dt.timedelta(days=int(months * 31))).isoformat()
    txt = get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}&cosd={start}", f"fred_{series}.csv")
    rows = list(csv.reader(io.StringIO(txt)))
    out = []
    for r in rows[1:]:
        if len(r) >= 2 and re.match(r"\d{4}-\d\d-\d\d$", r[0]) and num(r[1]) is not None:
            out.append((r[0], num(r[1])))
    return out


def ecb(flow, key, months):
    start = (TODAY - dt.timedelta(days=int(months * 31))).strftime("%Y-%m")
    url = f"https://data-api.ecb.europa.eu/service/data/{flow}/{key}?format=csvdata&startPeriod={start}"
    txt = get(url, f"ecb_{flow}_{key}.csv")
    rd = csv.DictReader(io.StringIO(txt))
    out = []
    for r in rd:
        d, v = (r.get("TIME_PERIOD") or "").strip(), num(r.get("OBS_VALUE"))
        if v is None:
            continue
        if re.match(r"\d{4}-\d\d$", d):
            d += "-01"
        if re.match(r"\d{4}-\d\d-\d\d$", d):
            out.append((d, v))
    return sorted(out)


def eurostat(dataset, geo, months, **filters):
    """One series from Eurostat's JSON-stat API (values are keyed by a flat index across all dimensions)."""
    q = urllib.parse.urlencode({"geo": geo, "lastTimePeriod": months, **filters})
    j = json.loads(get(f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{dataset}?{q}",
                       f"estat_{dataset}_{geo}.json"))
    ids, size, dims = j["id"], j["size"], j["dimension"]
    stride, acc = {}, 1
    for k, n in reversed(list(zip(ids, size))):
        stride[k] = acc
        acc *= n
    if any(n != 1 for k, n in zip(ids, size) if k != "time"):
        raise ValueError("Eurostat query matched more than one series")
    out = []
    for t, pos in dims["time"]["category"]["index"].items():
        v = j["value"].get(str(pos * stride["time"]))
        if v is not None and re.match(r"\d{4}-\d\d$", t):
            out.append((t + "-01", float(v)))
    return sorted(out)


def frankfurter(days):
    start = (TODAY - dt.timedelta(days=days)).isoformat()
    txt = get(f"https://api.frankfurter.dev/v1/{start}..?base=EUR&symbols=USD,GBP,CHF,JPY", "frankfurter.json")
    rates = json.loads(txt)["rates"]
    by = {}
    for d in sorted(rates):
        for c, v in rates[d].items():
            if num(v) is not None:
                by.setdefault(c, []).append((d, float(v)))
    return by


# ---------- figures ----------
def d(s):
    return dt.date.fromisoformat(s)


def figure(obs, freq):
    """Latest value, change over a week (daily) or a month (monthly), and the sparkline points."""
    obs = sorted(o for o in obs if o[1] is not None)
    if len(obs) < 2:
        raise ValueError("not enough observations")
    last_d, last_v = obs[-1]
    if (TODAY - d(last_d)).days > (21 if freq == "daily" else 120):
        raise ValueError(f"latest observation {last_d} is too old")
    if freq == "daily":
        ref = [o for o in obs if d(o[0]) <= d(last_d) - dt.timedelta(days=7)]
        ref_v = ref[-1][1] if ref else obs[0][1]
        spark = [o for o in obs if d(o[0]) > d(last_d) - dt.timedelta(days=30)]
        if ref and ref[-1] not in spark:
            spark = [ref[-1]] + spark
    else:
        ref_v = obs[-2][1]
        spark = obs[-13:]
    return {"value": last_v, "prev": ref_v, "asOf": last_d,
            "spark": [[a, round(b, 6)] for a, b in spark]}


def yoy(index_obs):
    m = {a[:7]: b for a, b in index_obs}
    out = []
    for a, b in index_obs:
        y, mo = int(a[:4]), int(a[5:7])
        prev = m.get(f"{y - 1}-{mo:02d}")
        if prev:
            out.append((a, (b / prev - 1) * 100))
    return out


def spread(a, b):
    mb = dict(b)
    return [(x, (v - mb[x]) * 100) for x, v in a if x in mb]


# id, block, label, short label (home strip), unit, decimals, change kind, freq, source key, source note, loader
FX = {}


def fx(c):
    return lambda: FX[c]


SPECS = [
    ("eurusd", "Currencies", "EUR/USD", "EUR/USD", "fx", 4, "pct", "daily", "ecbfx", "ECB reference rate", fx("USD")),
    ("eurgbp", "Currencies", "EUR/GBP", "EUR/GBP", "fx", 4, "pct", "daily", "ecbfx", "ECB reference rate", fx("GBP")),
    ("eurchf", "Currencies", "EUR/CHF", "EUR/CHF", "fx", 4, "pct", "daily", "ecbfx", "ECB reference rate", fx("CHF")),
    ("eurjpy", "Currencies", "EUR/JPY", "EUR/JPY", "fx", 2, "pct", "daily", "ecbfx", "ECB reference rate", fx("JPY")),
    ("ust10", "Rates", "US 10-year Treasury", "US 10Y", "pct", 2, "bp", "daily", "fred", "US Treasury (DGS10)",
     lambda: fred("DGS10", 2.5)),
    ("ust2", "Rates", "US 2-year Treasury", "US 2Y", "pct", 2, "bp", "daily", "fred", "US Treasury (DGS2)",
     lambda: fred("DGS2", 2.5)),
    ("fedfunds", "Rates", "Fed funds target (upper)", "Fed funds", "pct", 2, "bp", "daily", "fred",
     "Federal Reserve (DFEDTARU)", lambda: fred("DFEDTARU", 2.5)),
    ("ecbdfr", "Rates", "ECB deposit rate", "ECB deposit", "pct", 2, "bp", "daily", "ecb",
     "ECB (FM.D.U2.EUR.4F.KR.DFR.LEV)", lambda: ecb("FM", "D.U2.EUR.4F.KR.DFR.LEV", 2.5)),
    ("gr10", "Bonds", "Greece 10-year yield", "Greece 10Y", "pct", 2, "bp", "monthly", "ecb",
     "ECB long-term interest rates, monthly average", lambda: ecb("IRS", "M.GR.L.L40.CI.0000.EUR.N.Z", 15)),
    ("de10", "Bonds", "Germany 10-year yield", "Germany 10Y", "pct", 2, "bp", "monthly", "ecb",
     "ECB long-term interest rates, monthly average", lambda: ecb("IRS", "M.DE.L.L40.CI.0000.EUR.N.Z", 15)),
    ("grde", "Bonds", "Greece–Germany 10-year spread", "GR–DE spread", "bp", 0, "bp", "monthly", "ecb",
     "Greece minus Germany, from the two rows above", None),
    ("hicp_gr", "Inflation", "Greece inflation (HICP)", "Greece CPI", "pct", 1, "pp", "monthly", "estat",
     "Eurostat HICP, annual rate (prc_hicp_minr)",
     lambda: eurostat("prc_hicp_minr", "EL", 14, unit="RCH_A", coicop18="TOTAL")),
    ("hicp_ea", "Inflation", "Euro area inflation (HICP)", "Euro area CPI", "pct", 1, "pp", "monthly", "estat",
     "Eurostat HICP, annual rate (prc_hicp_minr)",
     lambda: eurostat("prc_hicp_minr", "EA", 14, unit="RCH_A", coicop18="TOTAL")),
    ("cpi_us", "Inflation", "US inflation (CPI)", "US CPI", "pct", 1, "pp", "monthly", "fred",
     "US BLS CPI-U, year on year (CPIAUCSL)", lambda: yoy(fred("CPIAUCSL", 30))),
    ("brent", "Commodities", "Brent crude", "Brent", "usd", 2, "pct", "daily", "fred",
     "US EIA, Europe Brent spot (DCOILBRENTEU)", lambda: fred("DCOILBRENTEU", 2.5)),
]
HOME = ["eurusd", "ust10", "ecbdfr", "grde", "hicp_ea", "brent"]
BLOCKS = ["Currencies", "Rates", "Bonds", "Inflation", "Commodities"]


def change(f, kind):
    v, p = f["value"], f["prev"]
    if kind == "pct":
        return round((v / p - 1) * 100, 2) if p else None
    if kind == "bp":
        return round((v - p) * (1 if f.get("_bp") else 100), 1)
    return round(v - p, 2)  # pp


# ---------- Research Desk notes ----------
def parse_day(s):
    s = (s or "").strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%d.%m.%Y"):
        try:
            return dt.datetime.strptime(s.split(" ")[0], fmt).date()
        except ValueError:
            pass
    return None


def week_notes():
    url = os.environ.get("MARKETS_NOTES_CSV", "").strip()
    if not url and not FIX:
        return None
    if url and urllib.parse.urlparse(url).hostname != "docs.google.com":
        print("MARKETS_NOTES_CSV must be a docs.google.com link; notes skipped")
        return None
    try:
        txt = get(url, "notes.csv")
    except Exception as e:
        print("notes: could not read the sheet:", e)
        return "keep"
    best = None
    for r in csv.DictReader(io.StringIO(txt)):
        r = {(k or "").strip(): (v or "").strip() for k, v in r.items()}
        if r.get("Approved", "").lower() not in ("yes", "y", "true", "x", "✓", "approved"):
            continue
        day = parse_day(r.get("Week ending"))
        if not day or day > TODAY or (TODAY - day).days > 14:
            continue
        idx = []
        for k, v in r.items():
            m = re.match(r"(.+?)\s*%$", k)
            if m and v:
                pv = num(v.replace("%", "").replace(",", ".").replace("+", ""))
                if pv is not None and abs(pv) < 50:
                    idx.append({"name": m.group(1).strip()[:40], "pct": round(pv, 2)})
        bullets = [r[k][:300] for k in ("Bullet 1", "Bullet 2", "Bullet 3") if r.get(k)]
        if bullets and (best is None or day > best[0]):
            best = (day, {"ending": day.isoformat(), "indices": idx, "bullets": bullets})
    return best[1] if best else None


# ---------- main ----------
def main():
    global FIX
    if "--fixtures" in sys.argv:
        FIX = sys.argv[sys.argv.index("--fixtures") + 1]
    try:
        old = json.load(open(OUT, encoding="utf-8"))
        old_items = {i["id"]: i for b in old.get("blocks", []) for i in b["items"]}
    except Exception:
        old, old_items = {}, {}

    try:
        FX.update(frankfurter(75))
    except Exception as e:
        print("frankfurter failed:", e)

    raw, items, fresh = {}, {}, 0
    for sid, block, label, short, unit, dp, kind, freq, src, note, load in SPECS:
        try:
            if sid == "grde":
                obs = spread(raw["gr10"], raw["de10"])
            else:
                obs = load()
            raw[sid] = obs
            f = figure(obs, freq)
            if sid == "grde":
                f["_bp"] = True
                f["value"], f["prev"] = round(f["value"]), round(f["prev"])
            item = {"id": sid, "label": label, "short": short, "unit": unit, "dp": dp,
                    "value": round(f["value"], 6), "change": change(f, kind), "changeUnit": kind,
                    "over": "week" if freq == "daily" else "month", "freq": freq, "asOf": f["asOf"],
                    "spark": f["spark"], "source": src, "note": note}
            fresh += 1
        except Exception as e:
            print(f"{sid}: {e}")
            item = old_items.get(sid)
            if item:
                item = dict(item, stale=True)
        if item:
            items[sid] = item

    if fresh < len(SPECS) / 2:
        print(f"Only {fresh} of {len(SPECS)} figures are fresh; markets.json left unchanged.")
        sys.exit(1)

    notes = week_notes()
    if notes == "keep":
        notes = old.get("week")

    out = {
        "updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "home": [h for h in HOME if h in items],
        "blocks": [{"title": b, "items": [i for s in SPECS if s[1] == b and (i := items.get(s[0]))]} for b in BLOCKS],
        "sources": [{"id": k, "name": v[0], "url": v[1]} for k, v in SOURCES.items()],
        "week": notes,
    }
    out["blocks"] = [b for b in out["blocks"] if b["items"]]
    # Only rewrite when a figure actually changed, so the nightly job doesn't commit just a new timestamp.
    strip = lambda o: {k: v for k, v in o.items() if k != "updated"}
    if old and strip(old) == strip(out):
        print("No changes.")
        return
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"Wrote {OUT}: {fresh}/{len(SPECS)} fresh" + (", with weekly notes" if notes else ""))


if __name__ == "__main__":
    main()
