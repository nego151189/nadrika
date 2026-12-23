# Herramientas de Nadrika

## nadrika-audit (Rust)

Audita SEO, accesibilidad, rendimiento y seguridad del sitio. Corre en cada push mediante
`.github/workflows/audit.yml` y bloquea el build si el puntaje baja de 90 % o falla un chequeo crítico.

```bash
# Compilar
cargo build --release --manifest-path tools/nadrika-audit/Cargo.toml

# Auditar el código local (incluye robots.txt, sitemap.xml y archivos referenciados)
./tools/nadrika-audit/target/release/nadrika-audit check index.html --site-dir . --strict

# Auditar el sitio en vivo (incluye headers de seguridad de Cloudflare)
./tools/nadrika-audit/target/release/nadrika-audit check https://nadrika.com/
```

## i18n (español, inglés, portugués)

`index.html` es la fuente en español. `/en/` y `/pt/` se generan; no se editan a mano.

```bash
# 1. Editar index.html   2. Traducir los textos nuevos en tools/i18n/strings.json   3. Generar:
python3 tools/i18n/build.py
```
