#!/usr/bin/env python3
"""Keeps data/research.json in step with the research folder. Run by .github/workflows/research.yml after an upload.

Each package from the Research Desk board or the Publisher holds research/<slug>/piece.json, which describes that piece.
This adds it to data/research.json, or updates it. Fields the package doesn't mention (a cover photo, say) are kept.
A piece whose folder has been deleted leaves the list. A broken piece.json stops the job, and GitHub sends an email.
"""
import datetime, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIST = os.path.join(ROOT, "data", "research.json")
SERIES = {"market-report": ("The A&F Market Report",) * 2, "explainer": ("Explainers", "Explainer"),
          "event-briefing": ("Event Briefings", "Event briefing"), "chart-of-the-week": ("Chart of the Week",) * 2}
TEXT = ("slug", "url", "series", "title", "summary", "date")
ALLOWED = set(TEXT) | {"authors", "checked_by", "minutes", "cover", "thumb", "pdf", "cover_line", "cover_photo", "cover_mask", "cover_alt",
                       "figure", "figures", "photo", "photo_alt", "photo_pos", "chart"}

def check(p, folder):
    bad = []
    if not isinstance(p, dict): return ["it isn't a piece description"]
    for k in TEXT:
        if not isinstance(p.get(k), str) or not p[k].strip(): bad.append(f"{k} is missing")
    if bad: return bad
    if p["slug"] != folder or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", folder): bad.append("slug doesn't match the folder name")
    if p["url"] != f"research/{folder}/": bad.append("url doesn't match the folder")
    if p["series"] not in SERIES: bad.append("unknown series " + p["series"])
    try: datetime.date.fromisoformat(p["date"])
    except ValueError: bad.append("date isn't YYYY-MM-DD")
    for k in ("authors", "checked_by"):
        v = p.get(k, [])
        if not isinstance(v, list) or not all(isinstance(x, str) and x.strip() for x in v): bad.append(k + " must be a list of names")
    if not p.get("authors"): bad.append("no author")
    f = p.get("figures", [])
    if not isinstance(f, list) or not all(isinstance(x, list) and 2 <= len(x) <= 3 and all(isinstance(y, str) for y in x) for x in f): bad.append("figures aren't in the right form")
    bad += ["unknown field " + k for k in p if k not in ALLOWED]
    for k in ("cover", "thumb", "pdf", "chart", "cover_photo", "cover_mask", "photo"):
        if k in p and (not isinstance(p[k], str) or ".." in p[k] or not p[k].startswith("research/") or not os.path.isfile(os.path.join(ROOT, p[k]))): bad.append(f"{k}: file not found")
    if not os.path.isfile(os.path.join(ROOT, "research", folder, "index.html")): bad.append("index.html is missing")
    return bad

def main():
    data = json.load(open(LIST, encoding="utf-8"))
    before = json.dumps(data, sort_keys=True)
    pieces = {p["slug"]: p for p in data["pieces"]}
    base, errors = os.path.join(ROOT, "research"), []
    for folder in sorted(os.listdir(base)):
        f = os.path.join(base, folder, "piece.json")
        if not os.path.isfile(f): continue
        try: p = json.load(open(f, encoding="utf-8"))
        except ValueError as x: errors.append(f"research/{folder}/piece.json can't be read: {x}"); continue
        bad = check(p, folder)
        if bad: errors.append(f"research/{folder}/piece.json: " + "; ".join(bad)); continue
        if pieces.get(folder) != {**pieces.get(folder, {}), **p}: print("listed:", folder)
        pieces[folder] = {**pieces.get(folder, {}), **p}
        if not any(s["id"] == p["series"] for s in data["series"]):
            data["series"].append({"id": p["series"], "name": SERIES[p["series"]][0], "one": SERIES[p["series"]][1]})
    for slug in list(pieces):
        if pieces[slug]["url"].startswith("research/") and not os.path.isfile(os.path.join(ROOT, pieces[slug]["url"], "index.html")):
            print("folder gone, removed from the list:", slug); del pieces[slug]
    data["pieces"] = sorted(pieces.values(), key=lambda p: p["date"], reverse=True)
    if json.dumps(data, sort_keys=True) != before:
        with open(LIST, "w", encoding="utf-8") as o: o.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    else: print("research list: no change")
    if errors:
        print("\nNOT PUBLISHED:\n" + "\n".join(errors)); return 1

if __name__ == "__main__":
    sys.exit(main())
