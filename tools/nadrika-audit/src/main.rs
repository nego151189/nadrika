//! nadrika-audit — auditoría de SEO, accesibilidad y seguridad para sitios Nadrika.
//!
//! Uso:
//!   nadrika-audit check index.html --site-dir .        (archivo local + archivos del sitio)
//!   nadrika-audit check https://nadrika.com/           (sitio en vivo, incluye headers HTTP)
//!   nadrika-audit check index.html --site-dir . --strict   (falla si el puntaje < 90 %)

use clap::{Parser, Subcommand};
use colored::*;
use regex::Regex;
use scraper::{Html, Selector};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process;

#[derive(Parser)]
#[command(name = "nadrika-audit", version, about = "Auditoría SEO, accesibilidad y seguridad para sitios Nadrika")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Audita un archivo HTML local o una URL
    Check {
        /// Ruta del HTML o URL (https://...)
        target: String,
        /// Carpeta raíz del sitio para revisar robots.txt, sitemap.xml y archivos referenciados
        #[arg(long)]
        site_dir: Option<PathBuf>,
        /// Falla (exit 1) si el puntaje es menor a 90 % o si falla un chequeo crítico
        #[arg(long)]
        strict: bool,
        /// Peso máximo recomendado por imagen, en KB
        #[arg(long, default_value_t = 200)]
        max_image_kb: u64,
    },
}

#[derive(Clone, Copy, PartialEq)]
enum Level {
    Critical,
    Normal,
}

struct Check {
    name: &'static str,
    category: &'static str,
    level: Level,
    passed: bool,
    message: String,
}

fn ok(name: &'static str, category: &'static str, level: Level, passed: bool, message: impl Into<String>) -> Check {
    Check { name, category, level, passed, message: message.into() }
}

fn main() {
    let cli = Cli::parse();
    let Commands::Check { target, site_dir, strict, max_image_kb } = cli.command;

    let is_url = target.starts_with("http://") || target.starts_with("https://");
    let mut headers: BTreeMap<String, String> = BTreeMap::new();

    let html = if is_url {
        let client = reqwest::blocking::Client::builder()
            .user_agent("nadrika-audit/0.2")
            .build()
            .unwrap_or_else(|e| fail(&format!("No se pudo crear el cliente HTTP: {e}")));
        let resp = client.get(&target).send().unwrap_or_else(|e| fail(&format!("No se pudo descargar {target}: {e}")));
        for (k, v) in resp.headers() {
            headers.insert(k.as_str().to_lowercase(), v.to_str().unwrap_or("").to_string());
        }
        resp.text().unwrap_or_else(|e| fail(&format!("No se pudo leer la respuesta: {e}")))
    } else {
        fs::read_to_string(&target).unwrap_or_else(|e| fail(&format!("No se pudo leer {target}: {e}")))
    };

    let doc = Html::parse_document(&html);
    let mut checks = html_checks(&doc, &html);
    if is_url {
        checks.extend(header_checks(&headers));
    }
    if let Some(dir) = site_dir.as_deref() {
        checks.extend(site_checks(&doc, dir, max_image_kb));
    }

    report(&target, &checks, strict);
}

fn fail(msg: &str) -> ! {
    eprintln!("{} {}", "✗".red(), msg);
    process::exit(2);
}

fn sel(s: &str) -> Selector {
    Selector::parse(s).expect("selector válido")
}

fn attr(doc: &Html, selector: &str, name: &str) -> Option<String> {
    doc.select(&sel(selector)).next().and_then(|e| e.value().attr(name).map(|s| s.trim().to_string()))
}

/* ---------------------------- HTML ---------------------------- */

fn html_checks(doc: &Html, raw: &str) -> Vec<Check> {
    let mut out = Vec::new();

    // <html lang>
    let lang = attr(doc, "html", "lang").unwrap_or_default();
    out.push(ok("lang", "Accesibilidad", Level::Critical, !lang.is_empty(),
        if lang.is_empty() { "Falta lang en <html>".into() } else { format!("lang=\"{lang}\"") }));

    // viewport
    let vp = attr(doc, r#"meta[name="viewport"]"#, "content").unwrap_or_default();
    out.push(ok("viewport", "Móvil", Level::Critical, vp.contains("width=device-width"),
        if vp.is_empty() { "Falta meta viewport".into() } else { format!("viewport: {vp}") }));

    // title
    let title = doc.select(&sel("title")).next().map(|t| t.text().collect::<String>().trim().to_string()).unwrap_or_default();
    let tl = title.chars().count();
    out.push(ok("title", "SEO", Level::Critical, (30..=65).contains(&tl),
        if tl == 0 { "Falta <title>".into() } else { format!("{tl} caracteres (ideal 30–65): {title}") }));

    // meta description
    let desc = attr(doc, r#"meta[name="description"]"#, "content").unwrap_or_default();
    let dl = desc.chars().count();
    out.push(ok("meta_description", "SEO", Level::Critical, (110..=160).contains(&dl),
        if dl == 0 { "Falta meta description".into() } else { format!("{dl} caracteres (ideal 110–160)") }));

    // canonical
    let canon = attr(doc, r#"link[rel="canonical"]"#, "href").unwrap_or_default();
    out.push(ok("canonical", "SEO", Level::Critical, canon.starts_with("https://"),
        if canon.is_empty() { "Falta link rel=canonical".into() } else { format!("canonical: {canon}") }));

    // robots meta: no debe bloquear la home
    let robots = attr(doc, r#"meta[name="robots"]"#, "content").unwrap_or_default().to_lowercase();
    out.push(ok("robots_meta", "SEO", Level::Critical, !robots.contains("noindex"),
        if robots.contains("noindex") { "La página tiene noindex".into() } else { "Indexable".to_string() }));

    // Open Graph
    let missing: Vec<&str> = ["og:title", "og:description", "og:image", "og:url", "og:type"]
        .into_iter()
        .filter(|p| attr(doc, &format!(r#"meta[property="{p}"]"#), "content").map_or(true, |c| c.is_empty()))
        .collect();
    out.push(ok("open_graph", "SEO", Level::Normal, missing.is_empty(),
        if missing.is_empty() { "Open Graph completo".into() } else { format!("Faltan: {}", missing.join(", ")) }));

    // Twitter card
    let tw = attr(doc, r#"meta[name="twitter:card"]"#, "content").unwrap_or_default();
    out.push(ok("twitter_card", "SEO", Level::Normal, !tw.is_empty(),
        if tw.is_empty() { "Falta twitter:card".into() } else { format!("twitter:card={tw}") }));

    // H1 único
    let h1 = doc.select(&sel("h1")).count();
    out.push(ok("h1_unico", "SEO", Level::Critical, h1 == 1, format!("{h1} etiqueta(s) <h1> (debe ser 1)")));

    // Jerarquía de encabezados: no saltar niveles (h2 -> h4)
    let mut prev = 0u8;
    let mut skips = Vec::new();
    for h in doc.select(&sel("h1, h2, h3, h4, h5, h6")) {
        let lvl = h.value().name()[1..].parse::<u8>().unwrap_or(1);
        if prev > 0 && lvl > prev + 1 {
            skips.push(format!("h{prev}→h{lvl}"));
        }
        prev = lvl;
    }
    out.push(ok("jerarquia_encabezados", "Accesibilidad", Level::Normal, skips.is_empty(),
        if skips.is_empty() { "Sin saltos de nivel".into() } else { format!("Saltos: {}", skips.join(", ")) }));

    // Imágenes: alt + dimensiones (evita saltos de layout / CLS)
    let imgs: Vec<_> = doc.select(&sel("img")).collect();
    let no_alt = imgs.iter().filter(|i| i.value().attr("alt").is_none()).count();
    out.push(ok("img_alt", "Accesibilidad", Level::Critical, no_alt == 0,
        format!("{} de {} imágenes sin atributo alt", no_alt, imgs.len())));
    let no_dims = imgs.iter().filter(|i| i.value().attr("width").is_none() || i.value().attr("height").is_none()).count();
    out.push(ok("img_dimensiones", "Rendimiento", Level::Normal, no_dims == 0,
        format!("{} de {} imágenes sin width/height", no_dims, imgs.len())));

    // JSON-LD: debe parsear y declarar Organization
    let mut ld_ok = 0;
    let mut ld_err = 0;
    let mut has_org = false;
    for s in doc.select(&sel(r#"script[type="application/ld+json"]"#)) {
        let txt = s.text().collect::<String>();
        match serde_json::from_str::<serde_json::Value>(&txt) {
            Ok(v) => {
                ld_ok += 1;
                if v.to_string().contains("\"Organization\"") { has_org = true; }
            }
            Err(_) => ld_err += 1,
        }
    }
    out.push(ok("json_ld", "SEO", Level::Critical, ld_ok > 0 && ld_err == 0 && has_org,
        format!("{ld_ok} bloque(s) válidos, {ld_err} con error, Organization: {}", if has_org { "sí" } else { "no" })));

    // Contenido mixto
    let mixed = Regex::new(r#"(?:src|href)\s*=\s*["']http://"#).unwrap().find_iter(raw).count();
    out.push(ok("contenido_mixto", "Seguridad", Level::Critical, mixed == 0,
        format!("{mixed} recurso(s) por http://")));

    // target=_blank sin rel=noopener
    let unsafe_blank = doc.select(&sel(r#"a[target="_blank"]"#))
        .filter(|a| !a.value().attr("rel").unwrap_or("").contains("noopener"))
        .count();
    out.push(ok("enlaces_noopener", "Seguridad", Level::Normal, unsafe_blank == 0,
        format!("{unsafe_blank} enlace(s) target=_blank sin rel=noopener")));

    // Manejadores inline (onclick=...) impiden una CSP estricta
    let inline = Regex::new(r#"\son[a-z]+\s*=\s*["']"#).unwrap().find_iter(raw).count();
    out.push(ok("sin_js_inline", "Seguridad", Level::Normal, inline == 0,
        format!("{inline} manejador(es) on*= en el HTML")));

    // Ofuscación de correo de Cloudflare guardada en el código fuente
    let cf = raw.contains("/cdn-cgi/l/email-protection") || raw.contains("__cf_email__");
    out.push(ok("correo_legible", "SEO", Level::Normal, !cf,
        if cf { "El HTML contiene correos ofuscados por Cloudflare".into() } else { "Correos en texto normal".to_string() }));

    // favicon y theme-color
    let icon = doc.select(&sel(r#"link[rel~="icon"]"#)).count();
    out.push(ok("favicon", "Marca", Level::Normal, icon > 0, format!("{icon} ícono(s) declarados")));
    let theme = attr(doc, r#"meta[name="theme-color"]"#, "content").unwrap_or_default();
    out.push(ok("theme_color", "Marca", Level::Normal, !theme.is_empty(),
        if theme.is_empty() { "Falta theme-color".into() } else { format!("theme-color {theme}") }));

    // HTML completo (detecta archivos truncados)
    let complete = raw.trim_end().to_lowercase().ends_with("</html>");
    out.push(ok("html_completo", "Integridad", Level::Critical, complete,
        if complete { "El documento cierra con </html>".into() } else { "El archivo parece truncado: no termina en </html>".to_string() }));

    out
}

/* ---------------------------- Headers HTTP ---------------------------- */

fn header_checks(h: &BTreeMap<String, String>) -> Vec<Check> {
    let mut out = Vec::new();
    let get = |k: &str| h.get(k).cloned().unwrap_or_default();

    let hsts = get("strict-transport-security");
    out.push(ok("hsts", "Seguridad", Level::Critical, hsts.contains("max-age"),
        if hsts.is_empty() { "Falta Strict-Transport-Security".into() } else { hsts.clone() }));

    let nosniff = get("x-content-type-options");
    out.push(ok("nosniff", "Seguridad", Level::Normal, nosniff.eq_ignore_ascii_case("nosniff"),
        if nosniff.is_empty() { "Falta X-Content-Type-Options".into() } else { nosniff.clone() }));

    let csp = get("content-security-policy");
    let xfo = get("x-frame-options");
    out.push(ok("antiframe", "Seguridad", Level::Normal, !xfo.is_empty() || csp.contains("frame-ancestors"),
        if xfo.is_empty() && !csp.contains("frame-ancestors") { "Falta X-Frame-Options o frame-ancestors".into() } else { "Protegido contra clickjacking".to_string() }));

    out.push(ok("csp", "Seguridad", Level::Normal, !csp.is_empty(),
        if csp.is_empty() { "Falta Content-Security-Policy".into() } else { "CSP presente".to_string() }));

    let refp = get("referrer-policy");
    out.push(ok("referrer_policy", "Seguridad", Level::Normal, !refp.is_empty(),
        if refp.is_empty() { "Falta Referrer-Policy (header)".into() } else { refp.clone() }));

    let perm = get("permissions-policy");
    out.push(ok("permissions_policy", "Seguridad", Level::Normal, !perm.is_empty(),
        if perm.is_empty() { "Falta Permissions-Policy".into() } else { "Permissions-Policy presente".to_string() }));

    out
}

/* ---------------------------- Archivos del sitio ---------------------------- */

fn site_checks(doc: &Html, dir: &Path, max_kb: u64) -> Vec<Check> {
    let mut out = Vec::new();

    let robots = fs::read_to_string(dir.join("robots.txt")).unwrap_or_default();
    let robots_ok = !robots.is_empty() && robots.to_lowercase().contains("sitemap:") && !robots.contains("Disallow: /\n");
    out.push(ok("robots_txt", "SEO", Level::Critical, robots_ok,
        if robots.is_empty() { "Falta robots.txt".into() } else if robots_ok { "robots.txt con Sitemap".to_string() } else { "robots.txt sin Sitemap o bloquea todo".to_string() }));

    let sitemap = fs::read_to_string(dir.join("sitemap.xml")).unwrap_or_default();
    let sm_ok = sitemap.contains("<urlset") && sitemap.contains("<loc>https://");
    out.push(ok("sitemap_xml", "SEO", Level::Critical, sm_ok,
        if sitemap.is_empty() { "Falta sitemap.xml".into() } else if sm_ok { format!("{} URL(s) en sitemap.xml", sitemap.matches("<url>").count()) } else { "sitemap.xml inválido".to_string() }));

    for (file, name, label) in [
        ("404.html", "pagina_404", "Página 404"),
        ("site.webmanifest", "manifest", "Web manifest"),
        (".well-known/security.txt", "security_txt", "security.txt"),
    ] {
        let exists = dir.join(file).exists();
        out.push(ok(name, "Sitio", Level::Normal, exists, format!("{label}: {}", if exists { "presente" } else { "falta" })));
    }

    // Referencias locales rotas (src/href que apuntan a archivos del sitio)
    let mut broken = Vec::new();
    let mut heavy = Vec::new();
    for el in doc.select(&sel("[src], link[href], a[href]")) {
        let v = el.value();
        let r = v.attr("src").or_else(|| v.attr("href")).unwrap_or("");
        if r.is_empty() || r.starts_with('#') || r.contains("://") || r.starts_with("mailto:") || r.starts_with("tel:") || r.starts_with("data:") || r == "/" {
            continue;
        }
        let clean = r.split(['?', '#']).next().unwrap_or("").trim_start_matches('/');
        let p = dir.join(clean);
        if !p.exists() {
            broken.push(r.to_string());
        } else if v.name() == "img" {
            if let Ok(m) = fs::metadata(&p) {
                if m.len() / 1024 > max_kb {
                    heavy.push(format!("{r} ({} KB)", m.len() / 1024));
                }
            }
        }
    }
    broken.sort();
    broken.dedup();
    out.push(ok("referencias_locales", "Integridad", Level::Critical, broken.is_empty(),
        if broken.is_empty() { "Todos los archivos referenciados existen".into() } else { format!("No existen: {}", broken.join(", ")) }));
    out.push(ok("peso_imagenes", "Rendimiento", Level::Normal, heavy.is_empty(),
        if heavy.is_empty() { format!("Todas las imágenes pesan ≤ {max_kb} KB") } else { format!("Pesadas: {}", heavy.join(", ")) }));

    out
}

/* ---------------------------- Reporte ---------------------------- */

fn report(target: &str, checks: &[Check], strict: bool) {
    println!();
    println!("{}", "━━━ Nadrika · Auditoría SEO y seguridad ━━━".blue().bold());
    println!("Objetivo: {}\n", target.dimmed());

    let mut passed = 0;
    let mut critical_fail = 0;
    for c in checks {
        let icon = if c.passed { passed += 1; "✓".green() } else if c.level == Level::Critical { critical_fail += 1; "✗".red() } else { "!".yellow() };
        println!("  {} {:<24} {:<14} {}", icon, c.name.bold(), format!("[{}]", c.category).dimmed(), c.message);
    }

    let total = checks.len();
    let pct = if total > 0 { passed * 100 / total } else { 0 };
    let line = format!("Puntaje: {passed}/{total} ({pct} %) · críticos fallidos: {critical_fail}");
    println!();
    println!("  {}", if pct >= 90 && critical_fail == 0 { line.green().bold() } else if pct >= 70 { line.yellow().bold() } else { line.red().bold() });
    println!();

    if strict && (pct < 90 || critical_fail > 0) {
        eprintln!("{} Modo estricto: el sitio no cumple el estándar Nadrika (≥ 90 % y 0 críticos).", "✗".red());
        process::exit(1);
    }
}
