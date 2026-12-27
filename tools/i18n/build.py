#!/usr/bin/env python3
"""Genera las versiones /en/ y /pt/ de cada página y mantiene iguales el encabezado y el pie.

  python3 tools/i18n/build.py          genera
  python3 tools/i18n/build.py --check  falla si algo está desactualizado o sin traducir
  python3 tools/i18n/build.py --list   muestra los textos traducibles

Fuentes en español: index.html y las páginas de PAGES. Traducciones: strings.json.
"""
import json, pathlib, re, sys, urllib.parse as U

ROOT = pathlib.Path(__file__).resolve().parents[2]
TABLE = pathlib.Path(__file__).with_name("strings.json")
SITE = "https://nadrika.com"
LOCALES = {"en": "en_US", "pt": "pt_BR"}
PAGES = [
    {"es": "/", "en": "/en/", "pt": "/pt/"},
    {
        "es": "/sistema-para-purificadoras-de-agua/",
        "en": "/en/water-purification-plant-software/",
        "pt": "/pt/sistema-para-purificadoras-de-agua/",
    },
    {
        "es": "/sistema-para-distribuidoras/",
        "en": "/en/distribution-management-software/",
        "pt": "/pt/sistema-para-distribuidoras/",
    },
    {
        "es": "/cuanto-cuesta-un-sistema-a-medida-en-guatemala/",
        "en": "/en/custom-software-cost-guatemala/",
        "pt": "/pt/quanto-custa-um-sistema-sob-medida-na-guatemala/",
    },
    {
        "es": "/calculadora-de-ahorro/",
        "en": "/en/savings-calculator/",
        "pt": "/pt/calculadora-de-economia/",
    },
    {
        "es": "/casos/",
        "en": "/en/case-studies/",
        "pt": "/pt/casos/",
    },
    {
        "es": "/software-a-medida-estados-unidos/",
        "en": "/en/custom-software-us-small-business/",
        "pt": "/pt/software-sob-medida-estados-unidos/",
    },
]
SHARED = [
    r'<svg width="0" height="0".*?</svg>\n\n',
    r'<header class="site-header">.*?</header>',
    r'<footer class="site-footer">.*</html>',
]
LETTER = re.compile(r"[A-Za-zÀ-ÿ]")
META = {"description", "og:title", "og:description", "og:image:alt", "twitter:title", "twitter:description"}
LD_KEYS = {"name", "headline", "slogan", "description", "text", "knowsAbout"}


def file_of(path):
    return ROOT / path.strip("/") / "index.html"


def walk(src, tr):
    """Recorre el HTML y pasa cada texto visible por tr()."""
    def text(m):
        s = m.group(1)
        core = s.strip()
        if not core or not LETTER.search(core):
            return m.group(0)
        i = s.index(core)
        return ">" + s[:i] + tr(core) + s[i + len(core):]

    def ld(node, key=None):
        if isinstance(node, dict):
            return {k: ld(v, k) for k, v in node.items()}
        if isinstance(node, list):
            return [ld(v, key) for v in node]
        return tr(node) if isinstance(node, str) and key in LD_KEYS else node

    out = []
    for part in re.split(r"(<style>.*?</style>|<script.*?</script>|<symbol.*?</symbol>|<!--.*?-->)", src, flags=re.S):
        if part.startswith('<script type="application/ld+json">'):
            data = json.loads(part[part.index(">") + 1: part.rindex("<")])
            part = '<script type="application/ld+json">\n' + json.dumps(ld(data), ensure_ascii=False, indent=2) + "\n</script>"
        elif not part.startswith(("<style", "<script", "<symbol", "<!--")):
            part = re.sub(r">([^<>]*)(?=<)", text, part)
            part = re.sub(r'(<meta (?:name|property)="([^"]+)" content=")([^"]*)"',
                          lambda m: m.group(1) + tr(m.group(3)) + '"' if m.group(2) in META else m.group(0), part)
            part = re.sub(r'(\s(?:alt|aria-label|aria-roledescription)=")([^"]+)(?=")', lambda m: m.group(1) + tr(m.group(2)), part)
            part = re.sub(r'(wa\.me/\d+\?text=|\?subject=)([^"]+)', lambda m: m.group(1) + U.quote(tr(U.unquote(m.group(2))), safe=""), part)
        out.append(part)
    return "".join(out)


def lang_links(html, paths):
    """El selector de idioma apunta a la misma página en cada idioma."""
    return re.sub(r'<a href="[^"]*" hreflang="(\w\w)"', lambda m: f'<a href="{paths[m.group(1)]}" hreflang="{m.group(1)}"', html)


def sync(page_src, home, paths):
    """Copia encabezado, íconos y pie de la portada a una página interna."""
    for rx in SHARED:
        block = re.search(rx, home, re.S).group(0)
        block = lang_links(re.sub(r'(<a [^>]*?)href="#', r'\1href="/#', block), paths)
        assert re.search(rx, page_src, re.S), rx
        page_src = re.sub(rx, lambda _: block, page_src, count=1, flags=re.S)
    return page_src


def build(src, lang, paths, table):
    missing = []

    def tr(s):
        if s not in table:
            missing.append(s)
            return s
        return s if table[s] is None else table[s][lang]

    p = walk(src, tr)
    es, url = SITE + paths["es"], SITE + paths[lang]
    for a, b in [
        ('<html lang="es-GT">', f'<html lang="{lang}">'),
        (f'<link rel="canonical" href="{es}">', f'<link rel="canonical" href="{url}">'),
        (f'property="og:url" content="{es}"', f'property="og:url" content="{url}"'),
        ('property="og:locale" content="es_GT"', f'property="og:locale" content="{LOCALES[lang]}"'),
        ('class="brand" href="/"', f'class="brand" href="/{lang}/"'),
        ('"inLanguage": "es-GT"', f'"inLanguage": "{lang}"'),
        ("/assets/brand/og-image.png", f"/assets/brand/og-image-{lang}.png"),
        (' aria-current="true"', ""),
        (f'data-lang="{lang}"', f'data-lang="{lang}" aria-current="true"'),
    ]:
        assert a in p, a
        p = p.replace(a, b)
    if paths["es"] != "/":
        p = p.replace(f'"{es}"', f'"{url}"').replace(f'"item": "{SITE}/"', f'"item": "{SITE}/{lang}/"')
        p = p.replace(f'hreflang="es" href="{url}"', f'hreflang="es" href="{es}"')
    p = p.replace('href="/#', f'href="/{lang}/#')
    for other in PAGES[1:]:
        p = re.sub(rf'href="{re.escape(other["es"])}"(?! hreflang)', f'href="{other[lang]}"', p)
    return p.replace("<head>", "<head>\n<!-- Generado por tools/i18n/build.py: no editar a mano -->", 1), missing


def main():
    check, bad = "--check" in sys.argv, 0
    home = file_of("/").read_text()
    sources = [(p, home if p["es"] == "/" else sync(file_of(p["es"]).read_text(), home, p)) for p in PAGES]
    if "--list" in sys.argv:
        seen = {}
        for _, src in sources:
            walk(src, lambda s: seen.setdefault(s, s))
        print("\n".join(seen))
        return 0
    table = json.loads(TABLE.read_text())
    for paths, src in sources:
        outputs = [(paths["es"], src, [])] + [(paths[l], *build(src, l, paths, table)) for l in LOCALES]
        for path, page, missing in outputs:
            for s in dict.fromkeys(missing):
                print(f"[{path}] sin traducir: {s}")
                bad = 1
            dest = file_of(path)
            if check:
                if not dest.exists() or dest.read_text() != page:
                    print(f"{dest.relative_to(ROOT)} está desactualizado")
                    bad = 1
            elif not missing:
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(page)
                print("generado", dest.relative_to(ROOT))
    return bad


if __name__ == "__main__":
    sys.exit(main())
