#!/usr/bin/env bash
# Revisa nadrika.com en vivo: páginas, redirecciones, DNS, correo y acceso de buscadores e IA.
# Uso: ./tools/revisar-en-vivo.sh [dominio]
# Termina con error si falla algo que afecta a visitantes, correo o buscadores.
set -u
D="${1:-nadrika.com}"
AUDIT="$(dirname "$0")/nadrika-audit/target/release/nadrika-audit"
fallos=0; avisos=0
bien()  { echo "  ✓ $*"; }
mal()   { echo "  ✗ $*"; fallos=$((fallos+1)); }
aviso() { echo "  ! $*"; avisos=$((avisos+1)); }
codigo() { curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$@"; }

echo "Páginas del sitemap"
urls=$(curl -s --max-time 20 "https://$D/sitemap.xml" | grep -oE '<loc>[^<]+' | sed 's/<loc>//')
[ -n "$urls" ] || mal "no se pudo leer sitemap.xml"
for u in $urls; do
  if salida=$("$AUDIT" check "$u" --strict 2>&1); then
    bien "$u · $(echo "$salida" | grep -oE '[0-9]+/[0-9]+ \([0-9]+ %\)')"
  else
    mal "$u"; echo "$salida" | grep '✗'
  fi
done

echo "Redirecciones"
for u in "http://$D/" "http://www.$D/" "https://www.$D/"; do
  fin=$(curl -sL -o /dev/null --max-time 20 -w '%{http_code} %{url_effective}' "$u")
  [ "$fin" = "200 https://$D/" ] && bien "$u → https://$D/" || mal "$u termina en: $fin"
done
[ "$(codigo "https://$D/pagina-que-no-existe/")" = 404 ] && bien "una página inexistente da 404" || mal "una página inexistente no da 404"

echo "Buscadores e IA (se identifica como cada bot; no prueba el bloqueo por IP)"
for b in Googlebot/2.1 bingbot/2.0 OAI-SearchBot/1.0 ChatGPT-User/1.0 GPTBot/1.2 PerplexityBot/1.0 Claude-SearchBot/1.0 ClaudeBot/1.0; do
  c=$(codigo -A "Mozilla/5.0 (compatible; $b)" "https://$D/")
  [ "$c" = 200 ] && bien "$b: 200" || aviso "$b: $c"
done
curl -s --max-time 20 "https://$D/robots.txt" | grep -qiE '^Disallow: */ *$' && mal "robots.txt bloquea el sitio completo a algún bot" || bien "robots.txt no bloquea a ningún bot"

echo "DNS y correo"
dns() { local r s; for s in 1.1.1.1 8.8.8.8 9.9.9.9; do r=$(dig +short +time=5 +tries=2 "$1" "$2" "@$s" | grep -v '^;'); [ -n "$r" ] && break; done; echo "$r"; }
TXT=$(dns TXT "$D"); echo "$TXT" | grep -q google-site || { sleep 5; TXT=$(dig +short TXT "$D" @8.8.8.8); }
echo "  · nameservers: $(dns NS "$D" | tr '\n' ' ')"
[ -n "$(dns MX "$D")" ] && bien "MX: $(dns MX "$D" | tr '\n' ' ')" || mal "no hay MX: el correo no llegaría"
[ "$(echo "$TXT" | grep -c 'v=spf1')" = 1 ] && bien "un solo SPF" || mal "SPF ausente o duplicado"
echo "$TXT" | grep -q google-site-verification && bien "verificación de Google presente" || mal "falta la verificación de Google"
dns TXT "_dmarc.$D" | grep -q 'v=DMARC1' && bien "DMARC" || aviso "falta DMARC"
[ -n "$(dns DS "$D")" ] && bien "DNSSEC" || aviso "falta DNSSEC"

echo
echo "Fallos: $fallos · Avisos: $avisos"
[ "$fallos" -eq 0 ]
