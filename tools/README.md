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
