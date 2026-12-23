#!/usr/bin/env python3
"""Genera /en/ y /pt/ a partir de index.html (español) y tools/i18n/strings.json.

  python3 tools/i18n/build.py          genera las versiones
  python3 tools/i18n/build.py --check  falla si están desactualizadas o falta traducir algo
  python3 tools/i18n/build.py --list   muestra los textos traducibles
"""
import html as H, json, pathlib, re, sys, urllib.parse as U

ROOT = pathlib.Path(__file__).resolve().parents[2]
TABLE = pathlib.Path(__file__).with_name("strings.json")
LOCALES = {"en": ("en", "en_US"), "pt": ("pt", "pt_BR")}
LETTER = re.compile(r"[A-Za-zÀ-ÿ]")
META = {"description", "og:title", "og:description", "og:image:alt", "twitter:title", "twitter:description"}
LD_KEYS = {"name", "slogan", "description", "text", "knowsAbout"}


def walk(src, tr):
    """Recorre el HTML y pasa cada texto visible por tr()."""
    def text(m):
        s = m.group(1)
        core = s.strip()
        if not core or not LETTER.search(core):
            return m.group(0)
        i = s.index(core)
        return ">" + s[:i] + tr(core) + s[i + len(core):] + "<"

    def ld(node, key=None):
        if isinstance(node, dict):
            return {k: ld(v, k) for k, v in node.items()}
        if isinstance(node, list):
            return [ld(v, key) for v in node]
        return tr(node) if isinstance(node, str) and key in LD_KEYS else node

    def wa(m):
        return m.group(1) + U.quote(tr(U.unquote(m.group(2))), safe="")

    def meta(m):
        return m.group(1) + tr(m.group(3)) + '"' if m.group(2) in META else m.group(0)

    out = []
    for part in re.split(r"(<style>.*?</style>|<script.*?</script>|<symbol.*?</symbol>|<!--.*?-->)", src, flags=re.S):
        if part.startswith('<script type="application/ld+json">'):
            data = json.loads(part[part.index(">") + 1: part.rindex("<")])
            part = '<script type="application/ld+json">\n' + json.dumps(ld(data), ensure_ascii=False, indent=2) + "\n</script>"
        elif not part.startswith(("<style", "<script", "<symbol", "<!--")):
            part = re.sub(r">([^<>]*)(?=<)", lambda m: text(re.match(r">([^<>]*)<", m.group(0) + "<"))[:-1], part)
            part = re.sub(r'(<meta (?:name|property)="([^"]+)" content=")([^"]*)"', meta, part)
            part = re.sub(r'(\s(?:alt|aria-label|aria-roledescription)=")([^"]+)(?=")', lambda m: m.group(1) + tr(m.group(2)), part)
            part = re.sub(r'(wa\.me/\d+\?text=|\?subject=)([^"]+)', wa, part)
        out.append(part)
    return "".join(out)


def build(src, lang, table):
    missing = []

    def tr(s):
        if s not in table:
            missing.append(s)
            return s
        v = table[s]
        return s if v is None else v[lang]

    code, og = LOCALES[lang]
    url = f"https://nadrika.com/{lang}/"
    p = walk(src, tr)
    for a, b in [
        ('<html lang="es-GT">', f'<html lang="{code}">'),
        ('<link rel="canonical" href="https://nadrika.com/">', f'<link rel="canonical" href="{url}">'),
        ('property="og:url" content="https://nadrika.com/"', f'property="og:url" content="{url}"'),
        ('property="og:locale" content="es_GT"', f'property="og:locale" content="{og}"'),
        ('class="brand" href="/"', f'class="brand" href="/{lang}/"'),
        ('"inLanguage": "es-GT"', f'"inLanguage": "{code}"'),
        ("/assets/brand/og-image.png", f"/assets/brand/og-image-{lang}.png"),
        (' aria-current="true"', ""),
        (f'data-lang="{lang}"', f'data-lang="{lang}" aria-current="true"'),
    ]:
        assert a in p, a
        p = p.replace(a, b)
    p = p.replace("<head>", "<head>\n<!-- Generado por tools/i18n/build.py: editar index.html y strings.json -->", 1)
    return p, missing


def main():
    src = (ROOT / "index.html").read_text()
    if "--list" in sys.argv:
        seen = []
        walk(src, lambda s: (seen.append(s) if s not in seen else None) or s)
        print("\n".join(seen))
        return 0
    table = json.loads(TABLE.read_text())
    bad = 0
    for lang in LOCALES:
        page, missing = build(src, lang, table)
        for s in dict.fromkeys(missing):
            print(f"[{lang}] sin traducir: {s}")
            bad = 1
        dest = ROOT / lang / "index.html"
        if "--check" in sys.argv:
            if not dest.exists() or dest.read_text() != page:
                print(f"{dest.relative_to(ROOT)} está desactualizado")
                bad = 1
        elif not missing:
            dest.parent.mkdir(exist_ok=True)
            dest.write_text(page)
            print("generado", dest.relative_to(ROOT))
    return bad


if __name__ == "__main__":
    sys.exit(main())
