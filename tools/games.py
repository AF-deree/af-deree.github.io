#!/usr/bin/env python3
"""The Daily Dividend (dereeafsociety.com/#play): builds and publishes all five of today's games by itself.

  python3 tools/games.py                    # (GitHub Action) publish today, Athens time. Does nothing if today is up.
  python3 tools/games.py --date 2027-02-01  # pretend it is another day (testing only)
  python3 tools/games.py --rehearse 60      # build the next 60 days in memory and check them; writes and prints no puzzle
  python3 tools/games.py --seal new.json    # encrypt new words or groups into data/games/banks/ (needs no secret)

Where things are
  data/games/companies.json  public  company facts, used by three of the games
  data/games/lock.json       public  the lock: anyone can add content with it, only GAMES_KEY can read it
  data/games/banks/*.json    public  Termle words and Connections groups, ENCRYPTED (RSA-OAEP + AES-GCM)
  data/games/config.json     public  "start" is the launch day; while it is empty the page shows a preview day
  data/games/today.json      public  which day is live and the list of past days (no answers)
  data/games/p/<date>.json   public  one file per day, written only on that day
  GAMES_KEY                  SECRET  GitHub Actions secret: opens the banks and decides the order of everything

Every choice is made with a keyed hash of the date, so nobody can work out a future day from this repository.
This repository's Action logs are public: never print an answer, a tile, a word or a company here.
"""
import argparse, base64, datetime as dt, glob, hashlib, hmac, itertools, json, os, random, shutil, sys
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "games")
COMPANY_REST, GROUP_REST, GRID_REST = 150, 9, 12   # days before the same thing may come back
MIN_ANSWERS = 30                                   # checked companies needed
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
    data = AESGCM(aes).encrypt(iv, json.dumps(content, ensure_ascii=False).encode(), None)
    b64 = lambda b: base64.b64encode(b).decode()
    name = f"banks/{dt.date.today().isoformat()}-{hashlib.sha256(data).hexdigest()[:6]}.json"
    save(name, {"key": b64(pub.encrypt(aes, oaep)), "iv": b64(iv), "data": b64(data)})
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
            out.append(json.loads(AESGCM(aes).decrypt(base64.b64decode(b["iv"]), base64.b64decode(b["data"]), None)))
    except (ValueError, InvalidTag):
        sys.exit("GAMES_KEY doesn't open the word and group banks. Paste the secret again.")
    return merge(out)


def merge(banks):
    """Later files add to earlier ones; the same word or group id replaces the old version."""
    words, groups = {}, {}
    for b in banks:
        for w, d in b.get("words", []):
            if len(w) != 5 or not w.isalpha() or not w.isupper() or not d.strip():
                sys.exit("A Termle word is broken: it needs five capital letters and a definition.")
            words[w] = d
        for g in b.get("groups", []):
            t = g.get("tiles", [])
            if (len(set(t)) != len(t) or len(t) < 4 or any(len(x) > 16 for x in t) or set(t) & set(g.get("also", []))
                    or not g.get("name") or not g.get("explain") or g.get("lv") not in (1, 2, 3, 4)):
                sys.exit(f"Connections group {g.get('id')} is broken.")
            groups[g["id"]] = g
    return words, groups


# ---------- the five games ----------
def pick_company(r, rows, used, day):
    pool = [c["id"] for c in rows if c.get("ans") and c.get("ok")]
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
    return [{"id": g["id"], "name": g["name"], "explain": g["explain"], "tiles": t} for g, t in zip(*best)]


def make_grid(r, d, recent):
    rows, family = d["companies"], {s: g for g, l in d["groups"] for s in l}
    country = lambda c: d["cities"][c["h"]][0]
    tests = {**{"s:" + g: (lambda c, g=g: family[c["s"]] == g) for g, _ in d["groups"]},
             **{k: (lambda c, f=f: f(c["f"])) for k, f in {**EARLY, **LATE}.items()}}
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


def make_higher(r, rows, avoid):
    """Eleven checked companies in a row. Neighbours are never in the same revenue band; the first calls have a wide gap."""
    pool = [c for c in rows if c.get("ok") and c["id"] != avoid]
    for _ in range(500):
        seq = [r.choice(pool)]
        while len(seq) < 11:
            gap = 2 if len(seq) <= 4 else 1
            nxt = [c for c in pool if c not in seq and abs(c["r"] - seq[-1]["r"]) >= gap]
            if not nxt:
                break
            seq.append(r.choice(nxt))
        if len(seq) == 11:
            return [c["id"] for c in seq]
    raise ValueError("no fair Higher or Lower run found")


def make_day(key, day, past, words, groups, data):
    """past: {date: puzzles}. Returns the five games for one day."""
    ago = lambda d: (day - d).days
    r = lambda game: rng(key, f"{game}|{day.isoformat()}")
    used = {p["g"]: d for d, p in sorted(past.items())}
    g = pick_company(r("guess"), data["companies"], used, day)
    seen = {p["t"][0]: d for d, p in sorted(past.items())}
    rest = max(0, len(words) - 15)
    pool = sorted(w for w in words if w not in seen or ago(seen[w]) >= rest)
    w = r("termle").choice(pool)
    return {"g": g,
            "c": make_connections(r("connections"), groups, {x["id"]: ago(d) for d, p in sorted(past.items()) for x in p["c"]}),
            "r": make_grid(r("grid"), data, [(p["r"]["rows"], p["r"]["cols"]) for d, p in past.items() if ago(d) <= GRID_REST]),
            "h": make_higher(r("higher"), data["companies"], g),
            "t": [w, words[w]]}


def check_companies(d):
    ids, sectors = set(), {s for g in d["groups"] for s in g[1]}
    for c in d["companies"]:
        if (c["id"] in ids or c["h"] not in d["cities"] or c["s"] not in sectors or not 1300 < c["f"] <= dt.date.today().year
                or not 0 <= c["r"] < len(d["revBands"]) or not 0 <= c["e"] < len(d["empBands"])):
            sys.exit(f"companies.json: row '{c.get('id')}' has a missing or wrong field")
        ids.add(c["id"])


# ---------- running ----------
def everything(key):
    data = load("companies.json")
    check_companies(data)
    words, groups = open_banks(key)
    return words, groups, data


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
        new = {"v": 2, "preview": True, "date": "", "n": 0, "days": [], "start": start.isoformat() if start else ""}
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
    today = make_day(key, day, past, *bank)
    save(f"p/{day}.json", {"n": n, "date": day.isoformat(), "d": veil(today)})
    days = days + [[n, day.isoformat()]]
    save("today.json", {"v": 2, "preview": False, "date": day.isoformat(), "n": n, "days": days, "start": start.isoformat()})
    for legacy in ("guess", "connections"):                     # files of the first version
        shutil.rmtree(path("p", legacy), ignore_errors=True)
    print(f"{day}: published day {n}")
    try:                                                        # tomorrow is tested today, so a problem gives a day's warning
        make_day(key, day + dt.timedelta(1), {**past, day: today}, *bank)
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
    print(f"rehearsal: {count} days from {first} are fine; words {len(bank[0])}, groups {len(bank[1])}, "
          f"false trails per Connections {sum(traps) / len(traps):.1f}")
    return past


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    ap.add_argument("--rehearse", type=int)
    ap.add_argument("--seal")
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(ZoneInfo("Europe/Athens")).date()
    if a.seal:
        seal(a.seal)
    elif a.rehearse:
        rehearse(key_bytes() or sys.exit("GAMES_KEY is needed"), today, a.rehearse)
    else:
        problems = run(today)
        for p in problems:
            print("ATTENTION:", p)
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
            f.write("alarm=" + " ".join(problems) + "\n")
