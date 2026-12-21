#!/usr/bin/env python3
"""Publish today's puzzles for The Daily Dividend (dereeafsociety.com/#play).

Usage:
  python3 tools/games.py                    # (GitHub Action) publish whatever is due today, Athens time
  python3 tools/games.py --date 2027-02-01  # pretend it is another day (testing only)
  python3 tools/games.py --check            # validate the files and the bank; prints counts, never answers

What is public and what is not
  data/games/companies.json   public   the company facts (every guess is compared with them)
  data/games/config.json      public   the launch date; while "start" is empty the page shows preview puzzles
  data/games/bank.json        public   the future Connections, ENCRYPTED in the Game Studio (RSA-OAEP + AES-GCM)
  data/games/today.json       public   which puzzle is live, and the list of past ones (no answers)
  data/games/p/<game>/<n>.json public  one file per puzzle, written only on its day
  GAMES_KEY                   SECRET   GitHub Actions secret; the only thing that opens the bank

Guess the Company needs no bank: the day's company is chosen with a keyed hash (HMAC) of the date, so nobody
can work out tomorrow's answer from this file without GAMES_KEY.
This repository's Action logs are public: never print an answer, a tile or a company here.
"""
import argparse, base64, datetime as dt, hashlib, hmac, json, os, sys
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "games")
REST_DAYS = 180        # a company can't be the answer again for this many days
MIN_ANSWERS = 30       # checked companies needed before Guess the Company goes live
MIN_CONNECTIONS = 4    # weeks of approved Connections needed before that game goes live
LOW_QUEUE = 2          # on Mondays the job fails (GitHub emails the owner) when fewer weeks than this are left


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
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    with open(path(name), "w", encoding="utf-8") as f:
        f.write(text)


def veil(payload):
    """Base64, so an answer isn't readable at a glance in the browser's network tab. Not encryption."""
    return base64.b64encode(json.dumps(payload, ensure_ascii=False).encode()).decode()


def unveil(text):
    return json.loads(base64.b64decode(text))


# ---------- the secret ----------
def key_bytes():
    raw = "".join(os.environ.get("GAMES_KEY", "").split())
    if not raw:
        return None
    try:
        return base64.b64decode(raw, validate=True)
    except Exception:
        sys.exit("GAMES_KEY isn't in the expected format. Copy it again from the Game Studio (one long line).")


def order(key, label):
    return hmac.new(hashlib.sha256(b"daily-dividend-order:" + key).digest(), label.encode(), hashlib.sha256).digest()


def open_bank(key):
    bank = load("bank.json")
    if not bank:
        return []
    if key is None:
        sys.exit("There is a puzzle bank but no GAMES_KEY secret, so it can't be opened.")
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    try:
        rsa = serialization.load_der_private_key(key, password=None)
        aes = rsa.decrypt(base64.b64decode(bank["key"]),
                          padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
        plain = AESGCM(aes).decrypt(base64.b64decode(bank["iv"]), base64.b64decode(bank["data"]), None)
    except (ValueError, InvalidTag):
        sys.exit("GAMES_KEY doesn't open data/games/bank.json. In the Game Studio, build the queue again with the "
                 "current lock, or update the secret.")
    puzzles = json.loads(plain).get("connections", [])
    for i, p in enumerate(puzzles):
        problem = broken(p)
        if problem:
            sys.exit(f"Puzzle {i + 1} in the queue is broken ({problem}). Fix it in the Game Studio and build again.")
    return puzzles


def broken(p):
    """Same basic rules as the Game Studio. Returns a reason without quoting the puzzle."""
    g = p.get("groups")
    if not p.get("id") or not isinstance(g, list) or len(g) != 4:
        return "needs an id and four groups"
    tiles = []
    for x in g:
        t = x.get("tiles")
        if not isinstance(t, list) or len(t) != 4 or not str(x.get("name", "")).strip() or not str(x.get("explain", "")).strip():
            return "a group is missing a name, an explanation or a tile"
        tiles += [str(s).strip().upper() for s in t]
    if len(set(tiles)) != 16 or "" in tiles:
        return "duplicate or empty tiles"
    if any(len(s) > 24 for s in tiles):
        return "a tile is longer than 24 characters"
    return ""


# ---------- choosing ----------
def pick_company(key, day, used, preview):
    rows = load("companies.json")["companies"]
    pool = [r["id"] for r in rows if r.get("ans") and (preview or r.get("ok"))]
    if not preview and len(pool) < MIN_ANSWERS:
        return None
    recent = {i for i, d in used.items() if (day - d).days < REST_DAYS}
    fresh = [i for i in pool if i not in recent]
    if not fresh:                               # small pool: take the ones used longest ago
        fresh = sorted(pool, key=lambda i: used.get(i, dt.date.min))[: max(1, len(pool) // 4)]
    label = ("preview|" if preview else "guess|") + day.isoformat() + "|"
    return min(fresh, key=lambda i: order(key or b"preview", label + i))


def published(game, listing):
    for n, date in listing.get(game, []):
        p = load(f"p/{game}/{n}.json")
        if p:
            yield n, dt.date.fromisoformat(date), unveil(p["d"])


def write(game, n, day, payload, preview=False):
    body = {"game": game, "n": n, "date": day.isoformat(), "d": veil(payload)}
    if preview:
        body["preview"] = True
    save(f"p/{game}/{n}.json", body)


def run(day):
    key, cfg = key_bytes(), load("config.json", {})
    old = load("today.json", {"games": {}})
    listing = {g: list(old["games"].get(g, {}).get("list", [])) for g in ("guess", "connections")}
    start = dt.date.fromisoformat(cfg["start"]) if cfg.get("start") else None
    live = bool(start and day >= start)
    if live and key is None:
        sys.exit("The games have started but the GAMES_KEY secret is missing.")
    alarms, games = [], {}

    # Guess the Company: one a day
    done = listing["guess"]
    if live and not (done and done[-1][1] >= day.isoformat()):
        used = {payload["id"]: d for _, d, payload in published("guess", listing)}
        c = pick_company(key, day, used, False)
        if c:
            n = done[-1][0] + 1 if done else 1
            write("guess", n, day, {"id": c})
            done.append([n, day.isoformat()])
        else:
            alarms.append(f"Guess the Company needs at least {MIN_ANSWERS} checked companies before it can go live.")
    if not done:
        write("guess", 0, day, {"id": pick_company(key, day, {}, True)}, preview=True)
    games["guess"] = {"n": done[-1][0] if done else 0, "date": done[-1][1] if done else day.isoformat(), "list": done}

    # Finance Connections: a new one on the first day, then every Monday
    done = listing["connections"]
    monday = day - dt.timedelta(days=day.weekday())
    due = live and (not done or done[-1][1] < monday.isoformat())
    left = None
    if live:
        seen = {payload["id"] for _, _, payload in published("connections", listing)}
        queue = [p for p in open_bank(key) if p["id"] not in seen]
        if due and queue and (done or len(queue) >= MIN_CONNECTIONS):
            p = queue.pop(0)
            n = done[-1][0] + 1 if done else 1
            write("connections", n, day, {"id": p["id"], "by": p.get("by", ""), "groups": [
                {"name": g["name"], "explain": g["explain"], "tiles": g["tiles"]} for g in p["groups"]]})
            done.append([n, day.isoformat()])
        elif due and not done:
            alarms.append(f"Finance Connections needs {MIN_CONNECTIONS} approved puzzles in the bank before it can go live.")
        elif due:
            alarms.append("The Connections queue is empty: last week's puzzle stays up. Upload a new bank.json.")
        left = len(queue)
        if day.weekday() == 0 and done and left < LOW_QUEUE and not alarms:
            alarms.append(f"Connections left in the queue: {left}. Approve more in the Game Studio and upload bank.json.")
    if not done and not os.path.exists(path("p/connections/0.json")):
        alarms.append("The preview Connections file is missing (data/games/p/connections/0.json).")
    games["connections"] = {"n": done[-1][0] if done else 0, "date": done[-1][1] if done else day.isoformat(), "list": done}

    new = {"v": 1, "date": day.isoformat(), "preview": not live, "games": games}
    changed = new != old
    if changed:
        save("today.json", new)
    print(f"{day}: {'live' if live else 'preview'}; guess #{games['guess']['n']}, connections #{games['connections']['n']}"
          + (f"; Connections left in the queue: {left}" if left is not None else ""))
    for a in alarms:
        print("ATTENTION:", a)
    return alarms if changed else []   # one email a day at most, not one per try


def check():
    d = load("companies.json")
    rows, ids = d["companies"], set()
    sectors = {s for g in d["groups"] for s in g[1]}
    for r in rows:
        ok = (r["id"] not in ids and r["h"] in d["cities"] and r["s"] in sectors and 1300 < r["f"] <= dt.date.today().year
              and 0 <= r["r"] < len(d["revBands"]) and 0 <= r["e"] < len(d["empBands"]) and str(r.get("src", "")).startswith("https://"))
        if not ok:
            sys.exit(f"companies.json: row '{r.get('id')}' has a missing or wrong field")
        ids.add(r["id"])
    print(f"companies: {len(rows)}, possible answers: {sum(1 for r in rows if r.get('ans'))}, "
          f"checked answers: {sum(1 for r in rows if r.get('ans') and r.get('ok'))}")
    if load("bank.json"):
        print(f"bank opens: {len(open_bank(key_bytes()))} Connections")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    if a.check:
        check()
    else:
        today = dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(ZoneInfo("Europe/Athens")).date()
        problems = run(today)
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a") as f:
            f.write("alarm=" + " ".join(problems) + "\n")
