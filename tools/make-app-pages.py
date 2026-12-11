#!/usr/bin/env python3
"""Make one real web page per app, in English, Malay and Chinese, so Google can list each app.

Run from the repository root after changing apps.json:  python3 tools/make-app-pages.py
(The GitHub Action in .github/workflows/app-pages.yml also runs it for you after every change to apps.json.)
Needs only Python 3, nothing to install. It writes:
  - app/<id>/index.html, ms/app/<id>/index.html, zh/app/<id>/index.html   one page per app and language
  - apps/index.html, ms/apps/index.html, zh/apps/index.html               a plain list of every app
  - sitemap.xml                                                           every page above, plus the home page
  - the app count in index.html (description, "… 48 useful farm apps", the Apps number)
Why: the home page shows each app at #app-<id>, and Google does not treat anything after # as its
own page. These pages give every app its own address, title and description, in each language.
Pages of apps that are no longer in apps.json are deleted. Do not edit the generated pages by hand.
"""
import datetime
import html
import json
import pathlib
import re
import shutil

SITE = "https://woobrothers.my"
ROOT = pathlib.Path(".")
LANGS = ["en", "ms", "zh"]
PREFIX = {"en": "", "ms": "/ms", "zh": "/zh"}
HTML_LANG = {"en": "en", "ms": "ms", "zh": "zh-Hans"}
LANG_NAME = {"en": "English", "ms": "Bahasa Malaysia", "zh": "华文"}
AUTHORS = {"bryan": "Bryan Woo", "stanley": "Stanley Woo"}
CATS = {
    "weather": {"zh": "天气与气候", "en": "Weather & climate", "ms": "Cuaca & iklim"},
    "field": {"zh": "卫星监测", "en": "Satellite", "ms": "Satelit"},
    "pest": {"zh": "病虫害", "en": "Pests", "ms": "Perosak"},
    "learn": {"zh": "学习", "en": "Learning", "ms": "Pembelajaran"},
    "manage": {"zh": "园地管理", "en": "Farm records", "ms": "Pengurusan"},
}
CAT_ORDER = list(CATS)
MONTHS = {
    "en": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    "ms": ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"],
}
T = {
    "en": {
        "free": "Free farm app", "badges": "Free · No sign-up · Non-profit",
        "openApp": "Open app", "soon": "Link coming soon", "about": "About this app", "feats": "Features",
        "shots": "Screenshots", "dev": "Developer", "added": "Added", "langs": "Languages", "cat": "Category",
        "more": "Full details and examples on woobrothers.my", "home": "Home", "all": "All apps",
        "dirTitle": "All our free farm apps",
        "dirText": "Every app is free to use, in your phone's browser. No sign-up, no fees.",
        "dirMeta": "{n} free farm apps for farmers and growers in Malaysia: weather, pests, durian, oil palm, soil. Non-profit, nothing for sale.",
        "foot": "© 2026 · Non-profit · Shared free",
    },
    "ms": {
        "free": "Aplikasi pertanian percuma", "badges": "Percuma · Tiada pendaftaran · Bukan untung",
        "openApp": "Buka aplikasi", "soon": "Pautan akan diumumkan", "about": "Tentang aplikasi", "feats": "Ciri-ciri",
        "shots": "Tangkapan skrin", "dev": "Pembangun", "added": "Ditambah", "langs": "Bahasa", "cat": "Kategori",
        "more": "Butiran penuh dan contoh di woobrothers.my", "home": "Utama", "all": "Semua aplikasi",
        "dirTitle": "Semua aplikasi pertanian percuma kami",
        "dirText": "Semua aplikasi percuma, terus dalam pelayar telefon. Tiada pendaftaran, tiada bayaran.",
        "dirMeta": "{n} aplikasi pertanian percuma untuk petani dan pekebun di Malaysia: cuaca, perosak, durian, sawit, tanah. Bukan untung, tiada jualan.",
        "foot": "© 2026 · Bukan untung · Dikongsi percuma",
    },
    "zh": {
        "free": "免费农业 App", "badges": "免费 · 不用注册 · 非营利",
        "openApp": "打开 App", "soon": "网址即将公布", "about": "介绍", "feats": "功能",
        "shots": "截图", "dev": "开发者", "added": "上架", "langs": "语言", "cat": "类别",
        "more": "在 woobrothers.my 看完整介绍和示意图", "home": "首页", "all": "全部 App",
        "dirTitle": "我们的免费农业 App",
        "dirText": "每个 App 都免费，用手机浏览器就能打开。不用注册，不用付钱。",
        "dirMeta": "{n} 个免费农业 App，给马来西亚的农民和园主：天气、病虫害、榴莲、油棕、土壤。非营利，什么都不卖。",
        "foot": "© 2026 · 非营利 · 免费分享",
    },
}
CJK = re.compile(r"[㐀-鿿豈-﫿]")
E = html.escape


def name_of(a, lang):
    """Same rule as NM() in index.html: Chinese shows the full name; English and Malay hide the Chinese part."""
    if lang == "zh":
        return a["name"]
    if isinstance(a.get(lang), dict) and a[lang].get("name"):
        return a[lang]["name"]
    kept = " · ".join(s for s in a["name"].split(" · ") if not CJK.search(s))
    return kept or a["name"]


def pick(v, lang):
    """Images may be one value for all languages or {en, zh, ms}; fall back to English like the site does."""
    if isinstance(v, dict):
        return v.get(lang) or v.get("en") or next(iter(v.values()), None)
    return v


def small(path):
    """Use the small copy in img/sm/ when there is one."""
    if not path:
        return path
    p = pathlib.Path(path)
    s = p.parent / "sm" / p.name
    return str(s) if s.exists() else path


def date_text(d, lang):
    y, m, day = (int(x) for x in d.split("-"))
    if lang == "zh":
        return f"{y}年{m}月{day}日"
    return f"{day} {MONTHS[lang][m - 1]} {y}"


def text(a, lang):
    return a.get(lang) or a.get("en") or {}


def cut(s, n=158):
    """Shorten to n characters at a word break (Chinese has no spaces, so it is cut at n)."""
    s = " ".join(s.split())
    if len(s) <= n:
        return s
    head = s[: n - 1]
    if " " in head and not CJK.search(head):
        head = head.rsplit(" ", 1)[0]
    return head.rstrip(" ,.;:·，。、") + "…"


def page_url(lang, path):
    return f"{SITE}{PREFIX[lang]}{path}"


def alternates(path):
    links = [f'<link rel="alternate" hreflang="{HTML_LANG[l]}" href="{page_url(l, path)}">' for l in LANGS]
    links.append(f'<link rel="alternate" hreflang="x-default" href="{page_url("en", path)}">')
    return "\n".join(links)


def lang_switch(lang, path):
    out = []
    for l in LANGS:
        if l == lang:
            out.append(f'<b lang="{HTML_LANG[l]}">{LANG_NAME[l]}</b>')
        else:
            out.append(f'<a href="{PREFIX[l]}{path}" hreflang="{HTML_LANG[l]}" lang="{HTML_LANG[l]}" data-lang="{l}">{LANG_NAME[l]}</a>')
    return " · ".join(out)


CSS = """
@font-face{font-family:"Bricolage Grotesque";src:url(/fonts/bricolage-grotesque-latin.woff2) format("woff2");font-weight:200 800;font-display:swap}
@font-face{font-family:"Figtree";src:url(/fonts/figtree-latin-400.woff2) format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"Figtree";src:url(/fonts/figtree-latin-600.woff2) format("woff2");font-weight:600 900;font-display:swap}
:root{--bg:#eef7f3;--surface:#fff;--soft:#e0f1ea;--ink:#15302a;--ink2:#2c4a42;--muted:#557069;--line:#cde4da;--accent:#0b7f62;--on-accent:#fff;
--cjk:"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",system-ui,sans-serif;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#0e141e;--surface:#151d2a;--soft:#1b2534;--ink:#e6ebf2;--ink2:#c3ccd8;--muted:#8b97a8;--line:#263245;--accent:#7fa2f0;--on-accent:#0e141e;color-scheme:dark}}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:400 16px/1.65 "Figtree",var(--cjk);-webkit-font-smoothing:antialiased}
a{color:var(--accent)}
img{max-width:100%;display:block}
.wrap{max-width:860px;margin:0 auto;padding:0 20px}
header{border-bottom:1px solid var(--line);background:var(--surface)}
header .wrap{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding-block:12px}
.brand{display:flex;align-items:center;gap:10px;font:800 18px "Bricolage Grotesque",var(--cjk);color:var(--ink);text-decoration:none}
.brand img{width:28px;height:28px}
.langs{font-size:14px;color:var(--muted)}
.langs b{color:var(--ink);font-weight:600}
nav.crumbs{font-size:14px;color:var(--muted);margin:20px 0 8px}
h1,h2{font-family:"Bricolage Grotesque",var(--cjk);line-height:1.2;letter-spacing:-.01em}
h1{font-size:clamp(28px,6vw,40px);font-weight:800}
h2{font-size:22px;margin:32px 0 12px}
.head{display:flex;gap:16px;align-items:center;margin:8px 0 12px}
.head img{width:72px;height:72px;border-radius:18px;flex:none}
.tag{font-size:18px;color:var(--ink2)}
.badges{display:inline-block;margin:6px 0 18px;padding:4px 12px;border-radius:99px;background:var(--soft);color:var(--ink2);font-size:14px}
.btn{display:inline-block;background:var(--accent);color:var(--on-accent);font-weight:600;padding:12px 22px;border-radius:12px;text-decoration:none}
.cover{margin:22px 0;border-radius:16px;overflow:hidden;border:1px solid var(--line)}
.meta{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;font-size:15px;margin:8px 0}
.meta dt{color:var(--muted)}
ul.feats{padding-left:22px}
ul.feats li{margin:4px 0}
.shots{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px}
.shots img{height:360px;width:auto;border-radius:14px;border:1px solid var(--line)}
.more{margin:28px 0}
.list{list-style:none;border-top:1px solid var(--line)}
.list li{border-bottom:1px solid var(--line)}
.list a{display:flex;gap:14px;align-items:center;padding:12px 0;color:var(--ink);text-decoration:none}
.list img{width:48px;height:48px;border-radius:12px;flex:none}
.list b{display:block;font-weight:600}
.list small{display:block;color:var(--muted);font-size:14px;line-height:1.4}
footer{margin-top:48px;border-top:1px solid var(--line);color:var(--muted);font-size:14px}
footer .wrap{padding-block:24px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
"""

# Carry the language people chose on to the full site, which remembers it in "wb-lang".
SCRIPT = """<script>document.addEventListener("click",e=>{const a=e.target.closest("a[data-lang]");if(a)try{localStorage.setItem("wb-lang",a.dataset.lang)}catch(_){}});</script>"""

# Visits are counted in GoatCounter like the rest of the site, under /app/<id>/ and /apps/ (with the language prefix).
GC = '<script data-goatcounter="https://woobrothers.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>'


def shell(lang, path, title, desc, body, og_image, jsonld):
    t = T[lang]
    return f"""<!doctype html>
<html lang="{HTML_LANG[lang]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{E(title)}</title>
<meta name="description" content="{E(desc)}">
<link rel="canonical" href="{page_url(lang, path)}">
{alternates(path)}
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/img/brand/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#eef7f3">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Woo Brothers">
<meta property="og:url" content="{page_url(lang, path)}">
<meta property="og:title" content="{E(title)}">
<meta property="og:description" content="{E(desc)}">
<meta property="og:image" content="{E(og_image)}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False, separators=(",", ":"))}</script>
<style>{CSS}</style>
</head>
<body>
<header><div class="wrap">
  <a class="brand" href="/" data-lang="{lang}"><img src="/img/brand/emblem-108.webp" alt="" width="28" height="28">Woo Brothers</a>
  <div class="langs">{lang_switch(lang, path)}</div>
</div></header>
<main class="wrap">
{body}
</main>
<footer><div class="wrap"><span>Woo Brothers · {E(t["foot"])}</span><a href="{PREFIX[lang]}/apps/">{E(t["all"])}</a></div></footer>
{SCRIPT}
{GC}
</body>
</html>
"""


def app_page(a, lang, by_cat):
    t, x = T[lang], text(a, lang)
    nm, tagline = name_of(a, lang), x.get("tagline", "")
    path = f"/app/{a['id']}/"
    cat = CATS.get(a["category"], {}).get(lang, a["category"])
    # Short enough for Google to show whole: about 60 letters, or 30 Chinese characters.
    room = (30 if lang == "zh" else 60) - len(nm)
    title = f"{nm}: {cut(tagline, max(room, 20))} | Woo Brothers" if tagline else f"{nm} · {t['free']} | Woo Brothers"
    desc = cut(f"{t['free']}. {x.get('description', '')}", 80 if lang == "zh" else 158)
    cover = pick(a.get("cover"), lang)
    shots = pick(a.get("screenshots") or [], lang) or []
    og_image = f"{SITE}/{cover}" if cover else f"{SITE}/img/brand/og-image.jpg?v=2"
    langs = [("ZH" if (lang != "zh" and s == "华") else s) for s in a.get("languages", [])]

    logo = f'<img src="/{E(a["logo"])}" alt="" width="72" height="72">' if a.get("logo") else ""
    parts = [
        f'<nav class="crumbs"><a href="/" data-lang="{lang}">{E(t["home"])}</a> › <a href="{PREFIX[lang]}/apps/">{E(t["all"])}</a> › {E(cat)}</nav>',
        f'<div class="head">{logo}<div><h1>{E(nm)}</h1><p class="tag">{E(tagline)}</p></div></div>',
        f'<span class="badges">{E(t["badges"])}</span>',
        f'<p><a class="btn" href="{E(a["url"])}" rel="noopener">{E(t["openApp"])}</a></p>' if a.get("url") else f'<p>{E(t["soon"])}</p>',
    ]
    if cover:
        parts.append(f'<div class="cover"><img src="/{E(small(cover))}" alt="{E(nm)}" loading="lazy"></div>')
    parts.append(f'<h2>{E(t["about"])}</h2><p>{E(x.get("description", ""))}</p>')
    feats = x.get("features") or []
    if feats:
        parts.append(f'<h2>{E(t["feats"])}</h2><ul class="feats">' + "".join(f"<li>{E(f)}</li>" for f in feats) + "</ul>")
    if shots:
        imgs = "".join(f'<img src="/{E(small(s))}" alt="{E(nm)} {E(t["shots"])} {i}" loading="lazy">' for i, s in enumerate(shots[:3], 1))
        parts.append(f'<h2>{E(t["shots"])}</h2><div class="shots">{imgs}</div>')
    meta = [(t["cat"], cat)]
    if a.get("author"):
        meta.append((t["dev"], AUTHORS.get(a["author"], a["author"])))
    if a.get("added"):
        meta.append((t["added"], date_text(a["added"], lang)))
    meta.append((t["langs"], " · ".join(langs)))
    parts.append('<dl class="meta">' + "".join(f"<dt>{E(k)}</dt><dd>{E(v)}</dd>" for k, v in meta) + "</dl>")
    parts.append(f'<p class="more"><a href="/#app-{E(a["id"])}" data-lang="{lang}">{E(t["more"])} →</a></p>')
    same = [b for b in by_cat.get(a["category"], []) if b["id"] != a["id"]][:6]
    if same:
        parts.append(f"<h2>{E(cat)}</h2>" + dir_list(same, lang))

    jsonld = [
        {
            "@context": "https://schema.org", "@type": "WebApplication", "name": nm,
            "url": page_url(lang, path), "description": x.get("description", ""),
            "applicationCategory": "Agriculture", "operatingSystem": "Web browser",
            "inLanguage": HTML_LANG[lang],
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "MYR"},
            **({"image": og_image} if cover else {}),
            **({"author": {"@type": "Person", "name": AUTHORS.get(a["author"], a["author"])}} if a.get("author") else {}),
            "publisher": {"@type": "Organization", "name": "Woo Brothers", "url": SITE + "/"},
        },
        {
            "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Woo Brothers", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": t["all"], "item": page_url(lang, "/apps/")},
                {"@type": "ListItem", "position": 3, "name": nm, "item": page_url(lang, path)},
            ],
        },
    ]
    return path, shell(lang, path, title, desc, "\n".join(parts), og_image, jsonld)


def dir_list(apps, lang):
    rows = []
    for a in apps:
        logo = f'<img src="/{E(a["logo"])}" alt="" width="48" height="48" loading="lazy">' if a.get("logo") else ""
        rows.append(f'<li><a href="{PREFIX[lang]}/app/{E(a["id"])}/">{logo}<span><b>{E(name_of(a, lang))}</b><small>{E(text(a, lang).get("tagline", ""))}</small></span></a></li>')
    return '<ul class="list">' + "".join(rows) + "</ul>"


def dir_page(apps, lang, by_cat):
    t, n, path = T[lang], len(apps), "/apps/"
    title = f"{t['dirTitle']} ({n}) | Woo Brothers"
    desc = t["dirMeta"].format(n=n)
    parts = [f'<nav class="crumbs"><a href="/" data-lang="{lang}">{E(t["home"])}</a> › {E(t["all"])}</nav>',
             f"<h1>{E(t['dirTitle'])}</h1>", f"<p>{E(t['dirText'])}</p>"]
    for c in sorted(by_cat, key=lambda k: CAT_ORDER.index(k) if k in CAT_ORDER else 99):
        parts.append(f"<h2>{E(CATS.get(c, {}).get(lang, c))}</h2>" + dir_list(by_cat[c], lang))
    jsonld = {"@context": "https://schema.org", "@type": "CollectionPage", "name": t["dirTitle"],
              "url": page_url(lang, path), "inLanguage": HTML_LANG[lang],
              "isPartOf": {"@type": "WebSite", "name": "Woo Brothers", "url": SITE + "/"}}
    return path, shell(lang, path, title, desc, "\n".join(parts), f"{SITE}/img/brand/og-image.jpg?v=2", jsonld)


def out_file(lang, path):
    return ROOT / (PREFIX[lang].lstrip("/")) / path.strip("/") / "index.html"


def main():
    apps = json.loads((ROOT / "apps.json").read_text(encoding="utf-8"))
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date().isoformat()
    old_sitemap = (ROOT / "sitemap.xml").read_text(encoding="utf-8") if (ROOT / "sitemap.xml").exists() else ""
    old_lastmod = dict(re.findall(r"<loc>([^<]+)</loc>\s*(?:<xhtml:link[^>]*>\s*)*<lastmod>([^<]+)</lastmod>", old_sitemap))

    by_cat = {}
    for a in apps:
        by_cat.setdefault(a["category"], []).append(a)

    pages = []  # (path, {lang: lastmod})
    written, changed = set(), 0
    for make in [lambda l: dir_page(apps, l, by_cat)] + [lambda l, a=a: app_page(a, l, by_cat) for a in apps]:
        mods = {}
        path = None
        for lang in LANGS:
            path, page = make(lang)
            f = out_file(lang, path)
            f.parent.mkdir(parents=True, exist_ok=True)
            same = f.exists() and f.read_text(encoding="utf-8") == page
            if not same:
                f.write_text(page, encoding="utf-8")
                changed += 1
            written.add(f.resolve())
            mods[lang] = old_lastmod.get(page_url(lang, path)) if same and old_lastmod.get(page_url(lang, path)) else today
        pages.append((path, mods))

    # Remove pages of apps that left apps.json.
    for base in [ROOT / "app", ROOT / "ms" / "app", ROOT / "zh" / "app"]:
        if base.exists():
            for d in base.iterdir():
                if d.is_dir() and (d / "index.html").resolve() not in written:
                    shutil.rmtree(d)

    # The app count shown on the home page.
    idx = ROOT / "index.html"
    s = idx.read_text(encoding="utf-8")
    n = len(apps)
    s2 = re.sub(r"(woobrothers\.my\): )\d+( free farm apps)", rf"\g<1>{n}\g<2>", s)
    s2 = re.sub(r"(soil… )\d+( useful farm apps)", rf"\g<1>{n}\g<2>", s2)
    s2 = re.sub(r'(id="numApps">)\d+(<)', rf"\g<1>{n}\g<2>", s2)
    if s2 != s:
        idx.write_text(s2, encoding="utf-8")
    home_mod = old_lastmod.get(SITE + "/", today)
    if s2 != s:
        home_mod = today

    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
             f"  <url><loc>{SITE}/</loc><lastmod>{home_mod}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>"]
    for path, mods in pages:
        alts = "".join(f'<xhtml:link rel="alternate" hreflang="{HTML_LANG[l]}" href="{page_url(l, path)}"/>' for l in LANGS)
        alts += f'<xhtml:link rel="alternate" hreflang="x-default" href="{page_url("en", path)}"/>'
        for lang in LANGS:
            lines.append(f"  <url><loc>{page_url(lang, path)}</loc><lastmod>{mods[lang]}</lastmod>{alts}</url>")
    lines.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{n} apps · {len(pages) * len(LANGS)} pages · {changed} changed · sitemap has {1 + len(pages) * len(LANGS)} addresses")


if __name__ == "__main__":
    main()
