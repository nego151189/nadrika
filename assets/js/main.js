/* Nadrika — interacciones del sitio. Sin dependencias externas. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Menú móvil ---------- */
  var toggle = document.querySelector('.nav-toggle');
  var links = document.getElementById('nav-links');
  if (toggle && links) {
    var setOpen = function (open) {
      links.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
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
        b.setAttribute('aria-label', 'Ver captura ' + (i + 1) + ' de ' + slides.length);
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
