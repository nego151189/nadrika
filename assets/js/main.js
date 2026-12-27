/* Nadrika — interacciones del sitio. Sin dependencias externas. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Idioma ---------- */
  var LANGS = {
    es: { path: '/', open: 'Abrir menú', close: 'Cerrar menú', shot: 'Ver captura {i} de {n}', ask: 'Esta página está disponible en español.', go: 'Ver en español', dismiss: 'Cerrar' },
    en: { path: '/en/', open: 'Open menu', close: 'Close menu', shot: 'View screenshot {i} of {n}', ask: 'This page is available in English.', go: 'View in English', dismiss: 'Close' },
    pt: { path: '/pt/', open: 'Abrir menu', close: 'Fechar menu', shot: 'Ver captura {i} de {n}', ask: 'Esta página está disponível em português.', go: 'Ver em português', dismiss: 'Fechar' }
  };
  var current = (document.documentElement.lang || 'es').slice(0, 2);
  if (!LANGS[current]) current = 'es';
  // Cada página declara sus versiones con hreflang; el selector lleva a la misma página en otro idioma.
  document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(function (l) {
    var k = l.getAttribute('hreflang');
    if (LANGS[k]) LANGS[k].path = new URL(l.href).pathname;
  });
  var T = LANGS[current];

  function readLang() { try { return localStorage.getItem('nadrika-lang'); } catch (e) { return null; } }
  function saveLang(l) { try { localStorage.setItem('nadrika-lang', l); } catch (e) { /* sin almacenamiento */ } }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-lang]');
    if (a) saveLang(a.getAttribute('data-lang'));
  });

  (function chooseLanguage() {
    var saved = readLang();
    var internal = document.referrer.indexOf(location.origin + '/') === 0;
    // Quien ya eligió idioma entra directo a su versión.
    if (LANGS[saved]) {
      if (saved !== current && !internal) location.replace(LANGS[saved].path + location.hash);
      return;
    }
    // Primera visita: se sugiere según el idioma del navegador, sin redirigir (así Google indexa cada versión).
    var prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''])
      .map(function (l) { return l.slice(0, 2).toLowerCase(); });
    var want = prefs.filter(function (l) { return LANGS[l]; })[0] || 'en';
    if (want === current) return;
    var W = LANGS[want];
    var bar = document.createElement('div');
    bar.className = 'lang-bar';
    bar.lang = want;
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', W.go);
    var text = document.createElement('span');
    text.textContent = W.ask;
    var go = document.createElement('a');
    go.className = 'btn btn-primary';
    go.href = W.path;
    go.setAttribute('data-lang', want);
    go.textContent = W.go;
    var x = document.createElement('button');
    x.type = 'button';
    x.setAttribute('aria-label', W.dismiss);
    x.textContent = '\u00d7';
    x.addEventListener('click', function () { saveLang(current); bar.remove(); });
    bar.append(text, go, x);
    document.body.appendChild(bar);
  })();

  /* ---------- Región ----------
     Cloudflare informa el país de la visita en /cdn-cgi/trace. No se redirige a nadie:
     a quien entra desde Estados Unidos se le acercan los precios en dólares, en el idioma de la página. */
  var US = {
    es: { path: '/software-a-medida-estados-unidos/', ask: '\u00bfTu negocio est\u00e1 en Estados Unidos?', go: 'Ver en d\u00f3lares' },
    en: { path: '/en/custom-software-us-small-business/', ask: 'Is your business in the United States?', go: 'See USD prices' },
    pt: { path: '/pt/software-sob-medida-estados-unidos/', ask: 'Seu neg\u00f3cio fica nos Estados Unidos?', go: 'Ver em d\u00f3lares' }
  }[current];
  if (location.pathname !== US.path && window.fetch) {
    fetch('/cdn-cgi/trace').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      if (!/^loc=US$/m.test(t)) return;
      var note = document.getElementById('precio-us');
      var plans = document.querySelector('#precios .section-head');
      if (note && plans) { note.classList.add('is-region'); plans.after(note); }
      var seen = null;
      try { seen = localStorage.getItem('nadrika-region'); } catch (e) { /* sin almacenamiento */ }
      if (seen || document.querySelector('.lang-bar')) return;
      var done = function () { try { localStorage.setItem('nadrika-region', 'us'); } catch (e) { /* sin almacenamiento */ } };
      var bar = document.createElement('div');
      bar.className = 'lang-bar';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', US.go);
      var text = document.createElement('span');
      text.textContent = US.ask;
      var go = document.createElement('a');
      go.className = 'btn btn-primary';
      go.href = US.path;
      go.textContent = US.go;
      go.addEventListener('click', done);
      var x = document.createElement('button');
      x.type = 'button';
      x.setAttribute('aria-label', T.dismiss);
      x.textContent = '\u00d7';
      x.addEventListener('click', function () { done(); bar.remove(); });
      bar.append(text, go, x);
      document.body.appendChild(bar);
    }).catch(function () { /* sin región, se muestra la página normal */ });
  }

  /* ---------- Menú móvil ---------- */
  var toggle = document.querySelector('.nav-toggle');
  var links = document.getElementById('nav-links');
  if (toggle && links) {
    var setOpen = function (open) {
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? T.close : T.open);
    };
    toggle.addEventListener('click', function () {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    links.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });
  }

  /* ---------- Armador de proyecto ---------- */
  var form = document.getElementById('armador');
  if (form) {
    var send = document.getElementById('plan-send');
    var last = 'ventas';
    var txt = function (id) { return document.getElementById(id).textContent.trim(); };
    var label = function (input) { return (input.parentNode.querySelector('strong') || input.nextElementSibling).textContent.trim(); };
    var show = function (attr, test) {
      form.querySelectorAll('[' + attr + ']').forEach(function (el) { el.hidden = !test(el.getAttribute(attr)); });
    };
    var update = function (e) {
      var areas = Array.prototype.slice.call(form.querySelectorAll('input[name="area"]:checked'));
      var keys = areas.map(function (a) { return a.value; });
      if (e && e.target.name === 'area' && e.target.checked) last = e.target.value;
      if (keys.indexOf(last) < 0) last = keys[keys.length - 1];
      var now = form.querySelector('input[name="hoy"]:checked');
      var when = form.querySelector('input[name="cuando"]:checked');
      show('data-area', function (v) { return keys.indexOf(v) >= 0; });
      show('data-ref', function (v) { return v === last; });
      show('data-now', function (v) { return !!now && v === now.value; });
      form.querySelector('.plan-empty').hidden = keys.length > 0;
      var lines = [txt('msg-hola')];
      if (areas.length) lines.push(txt('msg-que') + ' ' + areas.map(label).join(', '));
      if (now) lines.push(txt('msg-hoy') + ' ' + label(now));
      if (when) lines.push(txt('msg-cuando') + ' ' + label(when));
      send.href = 'https://wa.me/50241741369?text=' + encodeURIComponent(lines.join('\n'));
    };
    form.addEventListener('change', update);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    update();
  }

  /* ---------- Calculadora de ahorro ---------- */
  var calc = document.getElementById('calculadora');
  if (calc) {
    var MENSUAL = 375, SEMANAS = 4.33;
    var fmt = new Intl.NumberFormat(current === 'pt' ? 'pt-BR' : 'en-US', { maximumFractionDigits: 0 });
    var money = function (n) { return (n < 0 ? '\u2212' : '') + (current === 'es' ? 'Q' : 'GTQ ') + fmt.format(Math.abs(Math.round(n))); };
    var num = function (id) { var v = parseFloat(document.getElementById(id).value); return isFinite(v) && v > 0 ? v : 0; };
    var put = function (k, v) { calc.querySelector('[data-v="' + k + '"]').textContent = v; };
    var cta = document.getElementById('c-enviar');
    var hello = new URL(cta.href).searchParams.get('text');
    var row = function (k) { var dd = calc.querySelector('[data-v="' + k + '"]'); return dd.previousElementSibling.textContent + ': ' + dd.textContent; };
    var run = function () {
      var plan = document.getElementById('c-plan');
      var hoy = num('c-gente') * num('c-horas') * SEMANAS * num('c-costo') + num('c-errores');
      var ahorro = hoy * num('c-ahorro') / 100;
      var neto = ahorro - MENSUAL;
      var precio = parseFloat(plan.value);
      var meses = neto > 0 ? precio / neto : Infinity;
      var caso = neto <= 0 ? 'no' : meses > 24 ? 'lento' : meses < 1.5 ? 'uno' : 'bien';
      calc.querySelectorAll('[data-caso]').forEach(function (el) { el.hidden = el.getAttribute('data-caso') !== caso; });
      document.getElementById('c-ahorro-v').textContent = num('c-ahorro') + ' %';
      put('meses', isFinite(meses) ? Math.round(meses) : '\u2014');
      put('hoy', money(hoy)); put('ahorro', money(ahorro)); put('mensual', money(-MENSUAL));
      put('neto', money(neto)); put('anio', money(neto * 12 - precio));
      cta.href = 'https://wa.me/50241741369?text=' + encodeURIComponent([hello, plan.options[plan.selectedIndex].text, row('hoy'), row('ahorro')].join('\n'));
    };
    calc.addEventListener('input', run);
    calc.addEventListener('submit', function (e) { e.preventDefault(); });
    run();
  }

  /* ---------- Carruseles (scroll-snap nativo) ---------- */
  document.querySelectorAll('[data-carousel]').forEach(function (carousel) {
    var track = carousel.querySelector('.carousel-track');
    var slides = Array.prototype.slice.call(track.children);
    var media = carousel.closest('.platform-media');
    var dotsBox = media ? media.querySelector('.carousel-dots') : null;
    var prev = carousel.querySelector('.carousel-btn.prev');
    var next = carousel.querySelector('.carousel-btn.next');
    var index = 0;
    var dots = [];

    if (dotsBox) {
      slides.forEach(function (_, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', T.shot.replace('{i}', i + 1).replace('{n}', slides.length));
        b.addEventListener('click', function () { go(i); pause(); });
        dotsBox.appendChild(b);
        dots.push(b);
      });
    }

    function paint() {
      dots.forEach(function (d, i) { d.setAttribute('aria-current', i === index ? 'true' : 'false'); });
    }

    function go(i) {
      index = (i + slides.length) % slides.length;
      track.scrollTo({ left: slides[index].offsetLeft - track.offsetLeft, behavior: reduceMotion ? 'auto' : 'smooth' });
      paint();
    }

    // Sincroniza el índice cuando el usuario desliza con el dedo o el trackpad
    var raf = 0;
    track.addEventListener('scroll', function () {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(function () {
        var i = Math.round(track.scrollLeft / track.clientWidth);
        if (i !== index && i >= 0 && i < slides.length) { index = i; paint(); }
      });
    }, { passive: true });

    if (prev) prev.addEventListener('click', function () { go(index - 1); pause(); });
    if (next) next.addEventListener('click', function () { go(index + 1); pause(); });
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); pause(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); pause(); }
    });

    // Avance automático: solo visible, sin hover/foco, y si el usuario no pidió menos movimiento
    var timer = null, visible = false, hold = false, stoppedByUser = false;
    function tick() { if (visible && !hold && !stoppedByUser && !document.hidden) go(index + 1); }
    function start() { if (!timer && !reduceMotion) timer = setInterval(tick, 4800); }
    function pause() { stoppedByUser = true; }
    carousel.addEventListener('mouseenter', function () { hold = true; });
    carousel.addEventListener('mouseleave', function () { hold = false; });
    carousel.addEventListener('focusin', function () { hold = true; });
    carousel.addEventListener('focusout', function () { hold = false; });
    track.addEventListener('touchstart', pause, { passive: true });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { visible = en.isIntersecting; if (visible) start(); });
      }, { threshold: 0.5 }).observe(carousel);
    }

    paint();
  });

  /* ---------- Medición de clics en CTA (si hay analítica cargada) ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-track]');
    if (!el) return;
    var name = el.getAttribute('data-track');
    try {
      if (typeof window.gtag === 'function') window.gtag('event', 'lead_click', { cta: name });
      if (window.zaraz && typeof window.zaraz.track === 'function') window.zaraz.track('lead_click', { cta: name });
    } catch (err) { /* la analítica es opcional */ }
  });
})();
