#!/usr/bin/env python3
"""Pages and share pictures for the writers of The A&F Review.

GitHub runs this by itself after each upload (.github/workflows/research.yml). By hand, from the repo's main folder:
    pip install playwright   (uses the Chrome that is already installed)
    python3 tools/writers.py
For everyone who has at least one piece it writes research/by/<slug>/index.html (what LinkedIn and WhatsApp read;
visitors go straight on to /#research/by/<slug>) and card.jpg, 1200x630, with their latest number and headline.
"""
import hashlib, html, json, mimetypes, os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://dereeafsociety.com"
e = lambda s: html.escape(str(s), quote=True)
load = lambda n: json.load(open(os.path.join(ROOT, "data", n), encoding="utf-8"))

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{name} in The A&amp;F Review</title>
<meta name="description" content="{desc}">
<!-- Unlisted until The A&F Review launches. Remove this line at launch (in tools/writers.py, then run it). -->
<meta name="robots" content="noindex">
<link rel="canonical" href="{url}">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="Accounting &amp; Finance Society · Deree">
<meta property="og:title" content="{name} in The A&amp;F Review">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{url}card.jpg?v={ver}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{alt}">
<meta name="twitter:card" content="summary_large_image">
<!-- share picture made from {ver} -->
<link rel="icon" href="../../../assets/favicon.png">
<script>location.replace("/"+location.search+"#research/by/{slug}")</script>
</head>
<body><p><a href="/#research/by/{slug}">{name} in The A&amp;F Review</a></p></body>
</html>
"""
CARD = """<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,300;6..72,400&family=Source+Sans+3:wght@400&display=block">
<style>*{{margin:0;box-sizing:border-box}}#c{{position:relative;isolation:isolate;width:1200px;height:630px;background:#EFEBE1;color:#13232D;overflow:hidden;font-family:Newsreader,Georgia,serif}}#c>*{{position:absolute}}
.nm{{left:55px;top:48px;font-size:{size}px;line-height:.88;letter-spacing:-.05em;white-space:nowrap}}.gp{{inset:0 0 0 48%;background:#D5BA80;clip-path:polygon(40% 0,100% 0,100% 100%,0 100%);z-index:-1}}
.im{{right:0;bottom:0;height:630px;width:504px;z-index:-1;object-fit:cover;object-position:100% 0;clip-path:inset(0 0 0 6px)}}.im.b{{mix-blend-mode:multiply;filter:brightness(1.015)}}
.big{{right:60px;bottom:72px;font-weight:300;line-height:.74;letter-spacing:-.06em;font-variant-numeric:lining-nums;white-space:nowrap}}
.ft{{left:57px;bottom:55px;width:{fw}px;font-size:44px;line-height:1.14;letter-spacing:-.015em}}.ft b{{display:block;font-weight:300;font-size:114px;line-height:.9;letter-spacing:-.05em;font-variant-numeric:lining-nums;margin-bottom:20px}}.ft i{{display:block;font:400 30px/1.3 "Source Sans 3",Arial,sans-serif;letter-spacing:0;margin-top:16px}}</style>
<div id="c"><div class="nm">{first}<br>{last}</div><div class="gp"></div>{art}<div class="ft">{num}{line}<i>{role}, A&amp;F Society, Deree</i></div></div>"""

def main():
    pieces = sorted(load("research.json")["pieces"], key=lambda p: p["date"], reverse=True)
    people = load("writers.json")["writers"]
    made = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
        pg = b.new_page(viewport={"width": 1200, "height": 630})
        def serve(r):
            f = os.path.normpath(os.path.join(ROOT, r.request.url.split("site.test/")[1].split("?")[0]))
            if f.startswith(ROOT + os.sep) and os.path.isfile(f):
                r.fulfill(body=open(f, "rb").read(), content_type=mimetypes.guess_type(f)[0] or "application/octet-stream")
            else:
                r.abort()
        pg.route("http://site.test/**", serve)
        for w in people:
            wrote = [q for q in pieces if w["name"] in q.get("authors", [])]
            mine = [q for q in wrote if q["series"] != "chart-of-the-week"] or wrote or [q for q in pieces if w["name"] in q.get("checked_by", [])]
            if not mine:
                print("no piece yet, skipped:", w["slug"]); continue
            q = mine[0]
            num = str(q.get("figure") or (q.get("figures") or [[""]])[0][0])
            line = q.get("cover_line") or q["title"]
            parts = w["name"].split(); first, last = " ".join(parts[:-1]), parts[-1]
            if w.get("photo"):
                art = (f'<img class="im" src="http://site.test/{e(w["mask"])}">' if w.get("mask") else "") + f'<img class="im b" src="http://site.test/{e(w["photo"])}">'
            else:
                t = num or (parts[0][0] + last[0]).upper()
                art = f'<div class="big" style="font-size:{348 * min(1, 2.1 / len(t)):.0f}px">{e(t)}</div>'
            d = os.path.join(ROOT, "research", "by", w["slug"]); page, card = os.path.join(d, "index.html"), os.path.join(d, "card.jpg")
            h = hashlib.sha256(json.dumps([PAGE, CARD, w, num, line]).encode())
            for k in ("photo", "mask"):
                if w.get(k): h.update(open(os.path.join(ROOT, w[k]), "rb").read())
            ver = h.hexdigest()[:10]
            if os.path.isfile(card) and os.path.isfile(page) and f"share picture made from {ver}" in open(page, encoding="utf-8").read():
                continue
            pg.goto("about:blank")
            pg.set_content(CARD.format(size=round(144 * min(1, 9.6 / max(len(first), len(last), 1))), fw=500 if w.get("photo") else 520, first=e(first), last=e(last), art=art,
                                       num=f"<b>{e(num)}</b>" if num and w.get("photo") else "", line=e(line), role=e(w["role"])))
            pg.evaluate("document.fonts.ready")
            # a wide name shrinks so that it never touches the gold
            pg.evaluate("()=>{const n=document.querySelector('.nm');let f=parseFloat(getComputedStyle(n).fontSize);while(n.offsetWidth>650&&f>40)n.style.fontSize=(f-=2)+'px'}")
            pg.wait_for_function("[...document.images].every(i=>i.complete&&i.naturalWidth)")
            os.makedirs(d, exist_ok=True)
            pg.screenshot(path=card, type="jpeg", quality=90)
            url = f"{SITE}/research/by/{w['slug']}/"
            open(page, "w", encoding="utf-8").write(PAGE.format(
                name=e(w["name"]), slug=e(w["slug"]), url=url, ver=ver, alt=e(f'{w["name"]}. {num} {line}'.replace("  ", " ")),
                desc=e(f'{w["role"]}, Accounting & Finance Society, Deree. Latest: {line}')))
            made.append(w["slug"])
    print("made:", ", ".join(made) or "nothing, all up to date")

if __name__ == "__main__":
    sys.exit(main())
