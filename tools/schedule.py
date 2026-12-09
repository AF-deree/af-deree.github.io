#!/usr/bin/env python3
"""Turn a Deree Registrar class-schedule PDF into data/schedule/<term>.json for the Degree Planner.

Usage:
  python3 tools/schedule.py parse SPRING.pdf            # writes data/schedule/<term>.json and prints a check report
  python3 tools/schedule.py fetch                       # (GitHub Action) downloads every schedule PDF linked from the
                                                        # Registrar's page and rebuilds the files that changed

The PDF is read by position, the way a person reads it: words at the same height form one row, and
each weekday letter always sits in its own column. A file is only written if every check passes.
"""
import json, re, sys, os, hashlib, datetime, urllib.request

import pdfplumber

REGISTRAR = "https://www.acg.edu/current-students/registrar-academic-services/office-of-the-registrar/course_schedules/"
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "schedule")

# Column bands, in PDF points from the left edge (measured on the 2026-27 PDFs).
X_COURSE_MAX = 400
X_DAYS = (400, 495)
X_TIME = (490, 600)
X_INSTR = (600, 730)
X_COMMENT = 730
DAY_ORDER = "MTWRF"

ROW_RE = re.compile(r"^([A-Z]{2,4})\s+(\d{4}[A-Z]?)\s+([A-Z]{1,3}\d?)\s+(\S+)\s*(L\d|LE|PG)?\s*(.*)$")
TIME_RE = re.compile(r"(\d\d):(\d\d)(?::\d\d)?\s*-\s*(\d\d):(\d\d)")
MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august",
                                      "september", "october", "november", "december"], 1)}
NO_TIME_OK = re.compile(r"INTERN|INTRNSHP|THESIS|DISSERTATION|CAPSTONE|PROJECT|STUDY|RESEARCH|PRACTICUM|PLACEMENT|EAP|ENGLISH FOR ACADEMIC", re.I)


def stream_words(page):
    """Words in the order the PDF draws them. The Registrar's PDFs draw some text twice on top of itself,
    and sorting characters by position mixes those copies up ("09:30:-00"); file order keeps them apart."""
    words, cur = [], None
    for ch in page.chars:
        t = ch["text"]
        if cur is not None:
            same_line = abs(ch["top"] - cur["top"]) <= 2
            touching = -1 <= ch["x0"] - cur["x1"] <= 1.2
            if same_line and touching and t.strip():
                cur["text"] += t; cur["x1"] = ch["x1"]; continue
            if cur["text"].strip():
                words.append(cur)
            cur = None
        if t.strip():
            cur = {"text": t, "x0": ch["x0"], "x1": ch["x1"], "top": ch["top"]}
    if cur and cur["text"].strip():
        words.append(cur)
    return words


def rows_of(page, tol=3):
    words = stream_words(page)
    rows = []
    for w in sorted(words, key=lambda w: w["top"]):
        for r in rows:
            if abs(r["y"] - w["top"]) <= tol:
                r["w"].append(w)
                break
        else:
            rows.append({"y": w["top"], "w": [w]})
    for r in rows:
        r["w"].sort(key=lambda w: w["x0"])
    return rows


def header_info(pdf):
    """Term name and dates from the first page header, e.g. 'SPRING SEMESTER' + 'January 14 - April 23, 2027'."""
    text = pdf.pages[0].extract_text() or ""
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    term = next((l for l in lines if re.search(r"SEMESTER|SESSION|SUMMER|INTENSIVE|TERM", l) and "Academic" not in l), "")
    issued = next((l for l in lines if re.search(r"\d{1,2} \w+, \d{4}", l)), "")
    m_issued = re.search(r"(\d{1,2}) (\w+), (\d{4})", issued)
    rng = next((l for l in lines if re.search(r"\b(19|20)\d\d\b", l) and re.search(r"[A-Z][a-z]+ \d", l) and "Academic" not in l and l != issued), "")
    dates = re.findall(r"([A-Z][a-z]+)\s+(\d{1,2})", rng)
    year = int(re.findall(r"(20\d\d)", rng)[-1]) if re.findall(r"(20\d\d)", rng) else None
    def iso(mon, day, yr):
        return f"{yr:04d}-{MONTHS[mon.lower()]:02d}-{int(day):02d}"
    start = end = None
    if len(dates) >= 2 and year:
        (m1, d1), (m2, d2) = dates[0], dates[-1]
        y1 = year - 1 if MONTHS[m1.lower()] > MONTHS[m2.lower()] else year
        start, end = iso(m1, d1, y1), iso(m2, d2, year)
    t = term.upper()
    season = ("spring" if "SPRING" in t else "fall-intensive" if "INTENSIVE" in t else "fall" if "FALL" in t else
              "summer-ii" if re.search(r"SESSION II\b", t) else "summer-i" if re.search(r"SESSION I\b", t) else
              "summer-term" if "SUMMER" in t or "TERM" in t else "term")
    key = f"{season}-{(start or '0000')[:4] if season.startswith('fall') else year}"
    return {"key": key, "name": term.title(), "start": start, "end": end,
            "issued": f"{m_issued.group(3)}-{MONTHS[m_issued.group(2).lower()]:02d}-{int(m_issued.group(1)):02d}" if m_issued else None}


def parse(path):
    pdf = pdfplumber.open(path)
    info = header_info(pdf)
    meetings, problems, day_x = [], [], {}
    for pno, page in enumerate(pdf.pages, 1):
        for r in rows_of(page):
            ws = r["w"]
            left = " ".join(w["text"] for w in ws if w["x0"] < X_COURSE_MAX)
            m = ROW_RE.match(left)
            has_time = any(X_TIME[0] <= w["x0"] < X_TIME[1] and re.search(r"\d\d:\d\d", w["text"]) for w in ws)
            if not m:
                if has_time:
                    problems.append(f"p{pno}: a time with no course on its row: {' '.join(w['text'] for w in ws)}")
                elif re.match(r"^[A-Z]{2,4}\s+\d{4}", left):
                    problems.append(f"p{pno}: course row not understood: {left}")
                continue
            days = []
            for w in ws:
                if X_DAYS[0] <= w["x0"] < X_DAYS[1] and re.fullmatch(r"[MTWRF]", w["text"]):
                    days.append(w["text"])
                    day_x.setdefault(w["text"], set()).add(round(w["x0"]))
            t = TIME_RE.search(" ".join(w["text"] for w in ws if X_TIME[0] <= w["x0"] < X_TIME[1]))
            instr = " ".join(w["text"] for w in ws if X_INSTR[0] <= w["x0"] < X_INSTR[1]).strip()
            comment = " ".join(w["text"] for w in ws if w["x0"] >= X_COMMENT).strip()
            meetings.append({
                "code": f"{m.group(1)} {m.group(2)}", "sec": m.group(3), "sub": m.group(4), "lv": m.group(5) or "",
                "title": re.sub(r"\s+", " ", m.group(6)).strip(), "days": "".join(d for d in DAY_ORDER if d in days),
                "start": f"{t.group(1)}:{t.group(2)}" if t else "", "end": f"{t.group(3)}:{t.group(4)}" if t else "",
                "instr": instr, "lab": "LAB" in comment.upper(), "comment": comment, "page": pno})
    return info, meetings, problems, day_x


def build(info, meetings):
    courses = {}
    for x in meetings:
        c = courses.setdefault(x["code"], {"t": x["title"], "lv": x["lv"], "s": {}})
        key = x["sec"] + ("" if x["sub"] == "1" else "-" + x["sub"])
        s = c["s"].setdefault(key, {"i": "", "m": [], "code": f"{x['code']} {x['sec']} {x['sub']}"})
        names = s.setdefault("_names", [])
        if x["instr"] and x["instr"] not in names and not x["instr"].startswith("TBA"):
            names.append(x["instr"])
        if x["days"] and x["start"]:
            mt = [x["days"], x["start"], x["end"]] + (["L"] if x["lab"] else [])
            if mt not in s["m"]:
                s["m"].append(mt)
            if not ("07:00" <= x["start"] < x["end"] <= "23:30"):
                s["warn"] = f"The Registrar's schedule lists {x['start']}–{x['end']}, which looks like a typo. Check myACG."
        if x["sub"] == "OL" or "ONLINE" in x["comment"].upper():
            s["ol"] = 1
    for c in courses.values():
        for s in c["s"].values():
            s["m"].sort(key=lambda m: (len(m) > 3, DAY_ORDER.index(m[0][0]), m[1]))
            s["i"] = " & ".join(s.pop("_names")) or "TBA"
    return {"term": info["name"], "key": info["key"], "start": info["start"], "end": info["end"],
            "issued": info["issued"], "built": datetime.date.today().isoformat(), "courses": courses}


def check(info, meetings, problems, day_x, data):
    errs, notes = list(problems), []
    if not info["start"] or not info["end"]:
        errs.append("couldn't read the term dates from the header")
    # Semesters have 1,000+ meetings; intensive and summer sessions only a few dozen.
    small = any(w in info["key"] for w in ("intensive", "summer", "term"))
    if len(meetings) < (5 if small else 200):
        errs.append(f"only {len(meetings)} class meetings found")
    for d, xs in day_x.items():
        if max(xs) - min(xs) > 4:
            errs.append(f"day letter {d} found at more than one position: {sorted(xs)}")
    for x in meetings:
        if x["start"]:
            if not x["start"] < x["end"]:
                errs.append(f"time ends before it starts {x['code']} {x['sec']}: {x['start']}-{x['end']}")
            elif not ("07:00" <= x["start"] and x["end"] <= "23:30"):
                notes.append(f"Odd time published by the Registrar, kept with a warning: {x['code']} {x['sec']} {x['start']}-{x['end']}")
            if not x["days"]:
                errs.append(f"time with no days {x['code']} {x['sec']} p{x['page']}")
    no_time = sorted({f"{c} {k}  {v['t']}" for c, v in data["courses"].items() for k, s in v["s"].items() if not s["m"]})
    odd = [n for n in no_time if not NO_TIME_OK.search(n) and "-OL" not in n]
    notes.append(f"{len(meetings)} class meetings, {len(data['courses'])} courses, "
                 f"{sum(len(c['s']) for c in data['courses'].values())} sections, {sum(1 for x in meetings if x['lab'])} labs")
    notes.append(f"{len(no_time)} sections without a set time (internships, theses, online...)")
    if odd:
        notes.append("Sections without a time that don't look like internships/theses/online (check these):\n  " + "\n  ".join(odd))
    return errs, notes


def write(data):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, data["key"] + ".json")
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
    strip = lambda s: re.sub(r'"built":"[^"]*",?', "", s)
    if strip(old) == strip(body):
        return path, False
    open(path, "w", encoding="utf-8").write(body)
    idx_path = os.path.join(OUT_DIR, "index.json")
    idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {"terms": []}
    idx["terms"] = [t for t in idx["terms"] if t["key"] != data["key"]] + [
        {"key": data["key"], "term": data["term"], "start": data["start"], "end": data["end"], "issued": data["issued"]}]
    idx["terms"].sort(key=lambda t: t["start"] or "")
    json.dump(idx, open(idx_path, "w"), indent=1)
    return path, True


def run_parse(pdf_path):
    info, meetings, problems, day_x = parse(pdf_path)
    data = build(info, meetings)
    errs, notes = check(info, meetings, problems, day_x, data)
    print(f"{data['term']} ({data['start']} to {data['end']}), Registrar issue of {data['issued']}")
    for n in notes:
        print(" -", n)
    if errs:
        print("NOT WRITTEN. Problems:\n  " + "\n  ".join(errs[:40]))
        return False
    path, changed = write(data)
    print(("Wrote " if changed else "No change: ") + os.path.relpath(path))
    return True


def run_fetch():
    req = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (A&F Society schedule sync)"}), timeout=60).read()
    html = req(REGISTRAR).decode("utf-8", "replace")
    links = sorted(set(re.findall(r'href="(https?://www\.acg\.edu/wp-content/uploads/[^"]+\.pdf)"', html)))
    today = datetime.date.today().isoformat()
    ok = True
    for url in links:
        tmp = "/tmp/" + hashlib.md5(url.encode()).hexdigest() + ".pdf"
        try:
            open(tmp, "wb").write(req(url))
        except Exception as e:
            print("couldn't download", url, e); ok = False; continue
        try:
            info = header_info(pdfplumber.open(tmp))
        except Exception as e:
            print("skip", url, e); continue
        # Only terms that haven't started yet: the planner is for planning the next term. A term that is already
        # running (e.g. Fall in December) would otherwise become the timetable's first, default choice.
        if not info["start"] or info["start"] <= today:
            continue
        print("\n==", url)
        ok = run_parse(tmp) and ok
    return ok


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "parse":
        sys.exit(0 if run_parse(sys.argv[2]) else 1)
    if len(sys.argv) >= 2 and sys.argv[1] == "fetch":
        sys.exit(0 if run_fetch() else 1)
    print(__doc__)
