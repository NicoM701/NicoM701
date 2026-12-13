(() => {
  const language = document.querySelector('.language');
  const copy = document.querySelectorAll('[data-en]');
  const labels = document.querySelectorAll('[data-label]');
  for (const el of copy) el.dataset.de = el.textContent;
  for (const el of labels) el.dataset.deLabel = el.getAttribute('aria-label');

  const smile = document.querySelector('.smile-button');
  smile.addEventListener('click', () => smile.classList.add('winking'));
  smile.querySelector('.eye').addEventListener('animationend', () => {
    smile.classList.remove('winking');
  });

  const heart = document.querySelector('.heart-button');
  heart.addEventListener('click', () => heart.classList.add('broken'));
  heart.querySelector('.whole').addEventListener('animationend', () => {
    heart.classList.remove('broken');
  });

  const loadDeferredMedia = (el) => {
    if (el.dataset.src) {
      el.src = el.dataset.src;
      delete el.dataset.src;
    }
    if (el.dataset.poster) {
      el.poster = el.dataset.poster;
      delete el.dataset.poster;
    }
  };

  const hydrateWorkMedia = () => {
    const targets = document.querySelectorAll('#projects img[data-src], #projects video[data-poster]');
    if (!targets.length) return;
    if (typeof IntersectionObserver !== 'function') {
      targets.forEach(loadDeferredMedia);
      return;
    }
    const workObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        loadDeferredMedia(entry.target);
        workObserver.unobserve(entry.target);
      }
    }, { rootMargin: '600px' });
    targets.forEach(el => workObserver.observe(el));
  };

  if (document.readyState === 'complete') hydrateWorkMedia();
  else addEventListener('load', () => setTimeout(hydrateWorkMedia, 0), { once: true });

  const island = document.querySelector('.island');
  island.addEventListener('click', () => {
    island.querySelectorAll('img[data-src]').forEach(loadDeferredMedia);
    island.ariaPressed = String(island.ariaPressed !== 'true');
  });

  const prism = document.querySelector('.prism');
  const video = prism.querySelector('video');
  const error = prism.querySelector('.video-error');
  prism.addEventListener('click', () => {
    loadDeferredMedia(video);
    if (!video.paused) return video.pause();
    error.hidden = true;
    if (video.error) video.load();
    video.play().catch(reason => {
      if (reason.name !== 'AbortError') error.hidden = false;
    });
  });
  const updatePlayer = () => { prism.ariaPressed = String(!video.paused); };
  video.addEventListener('play', updatePlayer);
  video.addEventListener('pause', updatePlayer);
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) video.pause();
  }).observe(video);

  // A 20 kg bar with the standard plate set from FORM.
  const bar = document.querySelector('.bar');
  const weight = document.querySelector('.weight');
  const breakdown = document.querySelector('.breakdown strong');
  const steps = document.querySelectorAll('[data-step]');
  let total = 95;

  function renderBar() {
    const number = new Intl.NumberFormat(document.documentElement.lang);
    let remaining = (total - 20) / 2;
    const plates = [];
    for (const kg of [20, 15, 10, 5, 2.5, 1.25]) {
      while (remaining >= kg) {
        remaining -= kg;
        plates.push(kg);
      }
    }
    weight.textContent = number.format(total);
    const unit = document.createElement('small');
    unit.textContent = ' kg';
    weight.append(unit);
    breakdown.textContent = plates.length ? plates.map(kg => number.format(kg)).join(' + ') + ' kg' : '—';
    bar.replaceChildren(document.createElement('span'));
    for (const kg of plates) {
      const plate = document.createElement('i');
      plate.style.setProperty('--diameter', (26 + kg * 3.7) + '%');
      bar.prepend(plate);
      const opposite = plate.cloneNode();
      opposite.style.order = 3;
      bar.append(opposite);
    }
    for (const button of steps) {
      const value = total + Number(button.dataset.step);
      button.disabled = value < 20 || value > 140;
    }
  }

  for (const button of steps) {
    button.addEventListener('click', () => {
      total += Number(button.dataset.step);
      renderBar();
    });
  }

  function setLanguage(lang) {
    const english = lang === 'en';
    document.documentElement.lang = lang;
    document.title = english ? 'NicoM701 — Software & Projects' : 'NicoM701 — Software & Projekte';
    for (const el of copy) el.textContent = el.dataset[lang];
    for (const el of labels) el.setAttribute('aria-label', english ? el.dataset.label : el.dataset.deLabel);
    language.textContent = english ? 'DE' : 'EN';
    language.lang = english ? 'de' : 'en';
    language.setAttribute('aria-label', english ? 'Auf Deutsch wechseln' : 'Switch to English');
    renderBar();
  }

  let lang = /^de\b/i.test(navigator.language) ? 'de' : 'en';
  try {
    const preferred = localStorage.getItem('portfolio-language');
    if (preferred === 'de' || preferred === 'en') lang = preferred;
  } catch {}
  setLanguage(lang);
  language.addEventListener('click', () => {
    setLanguage(language.lang);
    try { localStorage.setItem('portfolio-language', document.documentElement.lang); } catch {}
  });
})();
