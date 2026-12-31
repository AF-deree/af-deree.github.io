#!/usr/bin/env python3
"""The Daily Dividend (dereeafsociety.com/play): builds and publishes all five of today's games by itself.

  python3 tools/games.py                    # (GitHub Action) publish today, Athens time. Does nothing if today is up.
  python3 tools/games.py --date 2027-02-01  # pretend it is another day (testing only)
  python3 tools/games.py --rehearse 60      # build the next 60 days in memory and check them; writes and prints no puzzle
  python3 tools/games.py --preview          # rebuild data/games/p/preview.json with the current format
  python3 tools/games.py --seal new.json    # encrypt new questions or groups into data/games/banks/ (needs no secret)

Where things are
  data/games/companies.json  public  company facts, used by three of the games
  data/games/lock.json       public  the lock: anyone can add content with it, only GAMES_KEY can read it
  data/games/banks/*.json    public  Candillion questions and Connections groups, ENCRYPTED (RSA-OAEP + AES-GCM)
  data/games/learn.json      public  how often each answer was given on PAST days (totals only), from the Society's own server
  data/games/config.json     public  "start" is the launch day; while it is empty the page shows a preview day
  data/games/line.json       public  yesterday's shortest Candillion question and its best answer, never today's
  data/games/today.json      public  which day is live and the list of past days (no answers)
  data/games/p/<date>.json   public  one file per day, written only on that day
  GAMES_KEY                  SECRET  GitHub Actions secret: opens the banks and decides the order of everything

Every choice is made with a keyed hash of the date, so nobody can work out a future day from this repository.
This repository's Action logs are public: never print an answer, a tile, a word or a company here.
"""
import argparse, base64, datetime as dt, glob, hashlib, hmac, json, os, random, shutil, sys, urllib.request, zlib
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "games")
COMPANY_REST, GROUP_REST, GRID_REST = 150, 9, 12   # days before the same thing may come back
MIN_ANSWERS = 30                                   # checked companies needed
TOPICS = [("accounting",), ("greece",), ("investing", "banking"), ("companies", "economy", "business", "money", "people"),
          ("accounting", "investing", "banking")]   # Candillion: what each of the five questions is about
EARLY = {"b1900": lambda y: y < 1900, "b1950": lambda y: y < 1950}
LATE = {"a1980": lambda y: y >= 1980, "a2000": lambda y: y >= 2000}
COUNTRIES = ["US", "GB", "FR", "DE", "GR", "NL", "IT", "ES"]


def path(*p):
    return os.path.join(ROOT, *p)


def load(name, default=None):
    try:
        with open(path(name), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save(name, obj):
    os.makedirs(os.path.dirname(path(name)), exist_ok=True)
    with open(path(name), "w", encoding="utf-8") as f:
        f.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n")


def veil(x):
    """Base64, so an answer isn't readable at a glance in the browser's network tab. Not encryption."""
    return base64.b64encode(json.dumps(x, ensure_ascii=False).encode()).decode()


def unveil(t):
    return json.loads(base64.b64decode(t))


# ---------- the secret ----------
def key_bytes():
    raw = "".join(os.environ.get("GAMES_KEY", "").split())
    if not raw:
        return None
    try:
        return base64.b64decode(raw, validate=True)
    except Exception:
        sys.exit("GAMES_KEY isn't in the expected format. Paste the whole line again, with nothing before or after it.")


def rng(key, label):
    """The same day always gives the same choices, and only the key holder can work them out."""
    k = hashlib.sha256(b"daily-dividend-order:" + key).digest()
    return random.Random(int.from_bytes(hmac.new(k, label.encode(), hashlib.sha256).digest(), "big"))


def crypto():
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    return serialization, AESGCM, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)


def seal(file):
    ser, AESGCM, oaep = crypto()
    with open(file, encoding="utf-8") as f:
        content = json.load(f)
    merge([content])                                    # stops here if anything is wrong
    pub = ser.load_der_public_key(base64.b64decode(load("lock.json")["key"]))
    aes, iv = AESGCM.generate_key(bit_length=256), os.urandom(12)
    data = AESGCM(aes).encrypt(iv, zlib.compress(json.dumps(content, ensure_ascii=False).encode(), 9), None)
    b64 = lambda b: base64.b64encode(b).decode()
    name = f"banks/{dt.date.today().isoformat()}-{hashlib.sha256(data).hexdigest()[:6]}.json"
    save(name, {"key": b64(pub.encrypt(aes, oaep)), "iv": b64(iv), "data": b64(data), "z": 1})
    print("wrote data/games/" + name)


def open_banks(key):
    from cryptography.exceptions import InvalidTag
    ser, AESGCM, oaep = crypto()
    out = []
    try:
        rsa = ser.load_der_private_key(key, password=None)
        for f in sorted(glob.glob(path("banks", "*.json"))):
            b = load(os.path.relpath(f, ROOT))
            aes = rsa.decrypt(base64.b64decode(b["key"]), oaep)
            raw = AESGCM(aes).decrypt(base64.b64decode(b["iv"]), base64.b64decode(b["data"]), None)
            out.append(json.loads(zlib.decompress(raw) if b.get("z") else raw))
    except (ValueError, InvalidTag):
        sys.exit("GAMES_KEY doesn't open the question and group banks. Paste the secret again.")
    return merge(out)


def merge(banks):
    """Later files add to earlier ones; the same question or group id replaces the old version."""
    cards, groups = {}, {}
    for b in banks:
        for q in b.get("cd", []):
            if q.get("off"):                                    # retired, for example because the home page asks it
                cards.pop(q["id"], None)
                continue
            names = [a[0] for a in q["a"]]
            if (len(set(names)) != len(names) or len(names) < 12 or not len(names) == len(q["r"]) == len(q["e"]) or not q["q"] or not q["t"]
                    or any(x not in (0, 1, 2, 3) for x in q["r"]) or "ok" in q and len(q["ok"]) != len(names)):
                sys.exit(f"Candillion question {q.get('id')} is broken.")
            cards[q["id"]] = q
        for g in b.get("groups", []):
            t = g.get("tiles", [])
            if (len(set(t)) != len(t) or len(t) < 4 or any(len(x) > 16 for x in t) or set(t) & set(g.get("also", []))
                    or not g.get("name") or not g.get("explain") or g.get("lv") not in (1, 2, 3, 4)):
                sys.exit(f"Connections group {g.get('id')} is broken.")
            groups[g["id"]] = g
    return cards, groups


# ---------- the five games ----------
def pick_company(r, rows, used, day):
    pool = [c["id"] for c in rows if c.get("ans") and c.get("ok") and not c.get("no")]
    if len(pool) < MIN_ANSWERS:
        raise ValueError(f"Guess the Company needs {MIN_ANSWERS} checked companies")
    rest = min(COMPANY_REST, len(pool) - 12)
    fresh = [i for i in pool if i not in used or (day - used[i]).days >= rest]
    return r.choice(fresh)


def solutions(groups, tiles, stop=2):
    """How many ways can the 16 tiles be shared out, four to each group? Counts every true membership, not only the chosen one."""
    fits = {t: [i for i, g in enumerate(groups) if t in g["tiles"] or t in g.get("also", [])] for t in tiles}
    left, todo = [4] * 4, sorted(tiles, key=lambda t: len(fits[t]))

    def go(k):
        if k == 16:
            return 1
        n = 0
        for i in fits[todo[k]]:
            if left[i]:
                left[i] -= 1
                n += go(k + 1)
                left[i] += 1
                if n >= stop:
                    break
        return n
    return go(0), sum(len(f) > 1 for f in fits.values())


def make_connections(r, groups, last):
    """last: {group id: days since it was used}. Groups that have rested longest go first, so all of them get their turn."""
    free = {}
    for lv in (1, 2, 3, 4):
        g = sorted((x for x in groups.values() if x["lv"] == lv and last.get(x["id"], 999) > GROUP_REST),
                   key=lambda x: (-last.get(x["id"], 999), x["id"]))
        free[lv] = g[:max(6, len(g) // 2)]
    best, score, want = None, -1, r.choice((1, 2, 2, 3))        # false trails wanted today
    for _ in range(400):
        four = [r.choice(free[lv]) for lv in (1, 2, 3, 4)]
        if sum(g.get("k") == "c" for g in four) > 1:            # at most one group of company names
            continue
        tiles = [r.sample(g["tiles"], 4) for g in four]
        flat = [t for x in tiles for t in x]
        if len(set(flat)) < 16:
            continue
        n, traps = solutions(four, flat)
        if n == 1 and min(traps, 4) > score:                    # exactly one answer, and as many false trails as possible
            best, score = (four, tiles), min(traps, 4)
            if score >= want:
                break
    if not best:
        raise ValueError("no fair Connections puzzle found")
    return [{"id": g["id"], "name": g["name"], "explain": g["explain"], "tiles": t, "tp": g.get("tp", "")} for g, t in zip(*best)]


def make_grid(r, d, recent):
    # only well-known companies decide whether a grid is fair; players may use any company in the list
    rows, family = [c for c in d["companies"] if c.get("ok")], {s: g for g, l in d["groups"] for s in l}
    country = lambda c: d["cities"][c["h"]][0]
    tests = {**{"s:" + g: (lambda c, g=g: family[c["s"]] == g) for g, _ in d["groups"]},
             **{k: (lambda c, f=f: bool(c["f"]) and f(c["f"])) for k, f in {**EARLY, **LATE}.items()}}
    cell = {(a, b): {c["id"] for c in rows if country(c) == a and t(c)} for a in COUNTRIES for b, t in tests.items()}
    for _ in range(3000):
        A, B = r.sample(COUNTRIES, 3), r.sample(sorted(tests), 3)
        if sum(b in EARLY for b in B) > 1 or sum(b in LATE for b in B) > 1:
            continue
        sizes = [len(cell[a, b]) for a in A for b in B]
        if min(sizes) < 2 or sum(s < 4 for s in sizes) > 2:     # every cell is possible, at most two are hard
            continue
        if any(len(set(A) & set(x)) == 3 and len(set(B) & set(y)) >= 2 or len(set(A) & set(x)) == 2 and set(B) == set(y) for x, y in recent):
            continue
        if matching([cell[a, b] for a in A for b in B]):
            return {"rows": A, "cols": B}
    raise ValueError("no fair Finance Grid found")


def matching(cells):
    """Can all nine cells be filled with nine different companies?"""
    owner = {}

    def place(i, seen):
        for c in cells[i]:
            if c not in seen:
                seen.add(c)
                if c not in owner or place(owner[c], seen):
                    owner[c] = i
                    return True
        return False
    return all(place(i, set()) for i in range(len(cells)))


# Higher or Lower has one category a day, in turn: (smallest gap allowed, gap for the first four calls).
# Revenue and staff are compared in bands, age in years.
KINDS = {"r": (1, 2), "e": (1, 2), "f": (8, 30)}


def make_higher(r, rows, avoid, kind="r"):
    """Eleven checked companies in a row. Neighbours are never too close to call; the first calls have a wide gap."""
    pool = [c for c in rows if c.get("ok") and kind not in c.get("no", "") and c["id"] != avoid]
    for _ in range(500):
        seq = [r.choice(pool)]
        while len(seq) < 11:
            gap = KINDS[kind][1 if len(seq) <= 4 else 0]
            nxt = [c for c in pool if c not in seq and abs(c[kind] - seq[-1][kind]) >= gap]
            if not nxt:
                break
            seq.append(r.choice(nxt))
        if len(seq) == 11:
            return [c["id"] for c in seq]
    raise ValueError("no fair Higher or Lower run found")


# ---------- Candillion ----------
# Every answer has a rating, 0 (first to mind) to 3 (needs real knowledge), and an estimate of how many players say it first.
# GUARD: an answer a crowd gives can never be sold as rare. LEARN: real answers can move one step from the rating, on strong evidence only.
GUARD = ((.20, 0), (.08, 1), (.03, 2))
WEIGHT = 30                                        # our estimate counts as much as 30 real players
RISE = {0: (.02, 60), 1: (.004, 250)}              # an easy answer that almost nobody gives, after this many plays, goes up a step
LIMIT = {0: .12, 1: .12, 2: .06, 3: .015}


def categories(q, counts, seed):
    names = [a[0] for a in q["a"]]
    est, rate = dict(zip(names, q["e"])), dict(zip(names, q["r"]))
    base = {a: min([rate[a]] + [t for g, t in GUARD if est[a] >= g]) for a in names}
    n = {a: counts.get(a, 0) for a in names}
    total = sum(n.values())
    if not total:
        return base, est
    r, draws, hi, lo = random.Random(seed), 250, dict.fromkeys(names, 0), dict.fromkeys(names, 0)
    for _ in range(draws):
        g = {a: r.gammavariate(est[a] * WEIGHT + n[a] + .02, 1) for a in names}
        s = sum(g.values())
        for a, v in g.items():
            hi[a] += v / s >= LIMIT[base[a]]
            lo[a] += v / s < RISE.get(base[a], (0,))[0]
    out = {}
    for a, b in base.items():
        out[a] = b - 1 if b and hi[a] / draws >= .8 else b + 1 if b < 2 and total >= RISE[b][1] and lo[a] / draws >= .9 else b
    return out, {a: (est[a] * WEIGHT + n[a]) / (WEIGHT + total) for a in names}


def make_candillion(key, day, cards, last, learned):
    """Five questions. Each place takes the question that has rested longest; ties are drawn with the key."""
    k, out = hashlib.sha256(b"candillion:" + key).digest(), []
    for topics in TOPICS:
        pool = [q for q in cards.values() if q["t"] in topics and q["id"] not in out]
        out.append(min(pool, key=lambda q: (last.get(q["id"], dt.date.min), hmac.new(k, q["id"].encode(), hashlib.sha256).digest()))["id"])
    return [price(cards[i], k, day, learned.get(i, {})) for i in out]


def price(q, k, day, counts):
    """The question as it is played today: a category for each answer, and one answer worth a Candillion."""
    cat, share = categories(q, counts, day.toordinal())
    fair = {a[0] for a, ok in zip(q["a"], q["ok"]) if ok} if "ok" in q else set(cat)
    rare = [a for a in cat if cat[a] == 3 and a in fair] or [a for a in cat if cat[a] == max(cat.values())]
    rare = sorted(rare, key=lambda a: -share[a])[:max(3, int(len(rare) * .7))]     # never the most obscure ones
    top = min(rare, key=lambda a: hmac.new(k, f"{q['id']}|{day}|{a}".encode(), hashlib.sha256).digest())
    rows = sorted(q["a"], key=lambda a: -share[a[0]])
    return {"id": q["id"], "t": q["t"], "q": q["q"], "h": q["h"], "a": [[a[0], 4 if a[0] == top else cat[a[0]], *a[1:]] for a in rows],
            "p": [round(share[a[0]] * 1000) for a in rows]}


def learn(today):
    """Totals from the Society's server. If it doesn't answer, yesterday's totals do."""
    old, url = load("learn.json", {}) or {}, (load("config.json", {}) or {}).get("board")
    if not url:
        return old
    try:
        with urllib.request.urlopen(url + "?p=learn", timeout=60) as f:
            new = json.loads(f.read(3_000_000))
        c = new["c"]
        assert new["ok"] and isinstance(c, dict)
        c = {str(q): {str(a): int(n) for a, n in x.items() if 0 < int(n) < 100000} for q, x in c.items()}
        if c != old:
            save("learn.json", c)
        return c
    except Exception as e:                          # never stop the games for this
        print("The server didn't send its totals:", type(e).__name__)
        return old


def make_day(key, day, past, cards, groups, data, learned=None):
    """past: {date: puzzles}. Returns the five games for one day."""
    ago = lambda d: (day - d).days
    r = lambda game: rng(key, f"{game}|{day.isoformat()}")
    used = {p["g"]: d for d, p in sorted(past.items())}
    g = pick_company(r("guess"), data["companies"], used, day)
    asked = {q["id"]: d for d, p in sorted(past.items()) for q in p.get("cd", [])}
    kind = list(KINDS)[day.toordinal() % len(KINDS)]
    return {"g": g,
            "c": make_connections(r("connections"), groups, {x["id"]: ago(d) for d, p in sorted(past.items()) for x in p["c"]}),
            "r": make_grid(r("grid"), data, [(p["r"]["rows"], p["r"]["cols"]) for d, p in past.items() if ago(d) <= GRID_REST]),
            "h": make_higher(r("higher"), data["companies"], g, kind),
            "k": kind,
            "cd": make_candillion(key, day, cards, asked, learned or {})}


def check_companies(d):
    ids, sectors = set(), {s for g in d["groups"] for s in g[1]}
    for c in d["companies"]:
        if (c["id"] in ids or c["h"] not in d["cities"] or c["s"] not in sectors or c["f"] is not None and not 1300 < c["f"] <= dt.date.today().year
                or c["r"] is not None and not 0 <= c["r"] < len(d["revBands"])
                or c["e"] is not None and not 0 <= c["e"] < len(d["empBands"])
                or any(c[k] is None and k not in c.get("no", "") for k in KINDS) and c.get("ok")
                or c.get("u") not in (0, 1, 2) or set(c.get("no", "")) - set(KINDS)
                or not 1300 < c.get("f2", 1900) <= dt.date.today().year):
            sys.exit(f"companies.json: row '{c.get('id')}' has a missing or wrong field")
        ids.add(c["id"])


# ---------- running ----------
def everything(key):
    data = load("companies.json")
    check_companies(data)
    cards, groups = open_banks(key)
    return cards, groups, data


def published(days):
    out = {}
    for _, d in days:
        f = load(f"p/{d}.json")
        if f:
            out[dt.date.fromisoformat(d)] = unveil(f["d"])
    return out


def run(day):
    key, start, old = key_bytes(), (load("config.json", {}) or {}).get("start"), load("today.json", {})
    start = dt.date.fromisoformat(start) if start else None
    if not start or day < start:
        new = {"v": 3, "preview": True, "date": "", "n": 0, "days": [], "start": start.isoformat() if start else ""}
        if new != old:
            save("today.json", new)
        if start and key is None:
            return [f"The games start on {start} but the GAMES_KEY secret is missing."]
        if start:
            rehearse(key, start, 3)
        print(f"{day}: preview" + (f", starting {start}" if start else ""))
        return []
    if old.get("date", "") >= day.isoformat():
        print(f"{day}: already published")
        return []
    if key is None:
        sys.exit("The games have started but the GAMES_KEY secret is missing.")
    days = old.get("days", []) if not old.get("preview") else []
    past, bank = published(days), everything(key)
    n = (day - start).days + 1
    learned = learn(day)
    today = make_day(key, day, past, *bank, learned)
    save(f"p/{day}.json", {"n": n, "date": day.isoformat(), "d": veil(today)})
    yesterday = past.get(day - dt.timedelta(1))                 # one finished question and its rarest answer, for the website's strip
    if yesterday:
        pairs = [(q["q"], next(a[0] for a in q["a"] if a[1] == 4)) for q in yesterday["cd"] if any(a[1] == 4 for a in q["a"])]
        if pairs:
            q, a = min(pairs, key=lambda x: len(x[0]) + len(x[1]))
            save("line.json", {"date": (day - dt.timedelta(1)).isoformat(), "q": q, "a": a})
    days = days + [[n, day.isoformat()]]
    save("today.json", {"v": 3, "preview": False, "date": day.isoformat(), "n": n, "days": days, "start": start.isoformat()})
    for legacy in ("guess", "connections"):                     # files of the first version
        shutil.rmtree(path("p", legacy), ignore_errors=True)
    print(f"{day}: published day {n}")
    try:                                                        # tomorrow is tested today, so a problem gives a day's warning
        make_day(key, day + dt.timedelta(1), {**past, day: today}, *bank, learned)
    except Exception as e:
        return [f"Tomorrow's games can't be built: {e}"]
    return []


def rehearse(key, first, count):
    past, bank, traps = {}, everything(key), []
    for i in range(count):
        d = first + dt.timedelta(i)
        past[d] = make_day(key, d, past, *bank)
        four = [{**bank[1][g["id"]]} for g in past[d]["c"]]
        n, t = solutions(four, [x for g in past[d]["c"] for x in g["tiles"]])
        assert n == 1
        traps.append(t)
    print(f"rehearsal: {count} days from {first} are fine; questions {len(bank[0])}, groups {len(bank[1])}, "
          f"false trails per Connections {sum(traps) / len(traps):.1f}")
    return past


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    ap.add_argument("--rehearse", type=int)
    ap.add_argument("--seal")
    ap.add_argument("--preview", action="store_true")
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(ZoneInfo("Europe/Athens")).date()
    if a.seal:
        seal(a.seal)
    elif a.preview:                                             # the test day shown before the start: keeps its puzzles, renews the format
        key = key_bytes() or sys.exit("GAMES_KEY is needed")
        cards, groups, co = everything(key)
        f = load("p/preview.json")
        d = unveil(f["d"])
        d.pop("t", None)
        for g in d["c"]:
            g["tp"] = groups.get(g["id"], {}).get("tp", "")
        d["k"] = "f"
        d["h"] = make_higher(random.Random(7), co["companies"], d["g"], "f")
        d["cd"] = make_candillion(b"preview", dt.date(2027, 1, 1), cards, {}, {})
        save("p/preview.json", {**f, "d": veil(d)})
    elif a.rehearse:
        rehearse(key_bytes() or sys.exit("GAMES_KEY is needed"), today, a.rehearse)
    else:
        problems = run(today)
        for p in problems:
            print("ATTENTION:", p)
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
            f.write("alarm=" + " ".join(problems) + "\n")
