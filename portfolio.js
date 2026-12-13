(() => {
  const collage = document.querySelector('#moodboard');
  const video = collage.querySelector('video');
  const poster = new Image();
  poster.fetchPriority = 'high';
  poster.src = video.poster;

  // Keep the decoded first frame on screen until the full loop is ready.
  async function startLoop(still) {
    const loop = new Image();
    loop.alt = still.alt;
    loop.className = still.className;
    if (still.width) loop.width = still.width;
    if (still.height) loop.height = still.height;
    loop.draggable = false;
    loop.fetchPriority = 'low';
    loop.src = still.dataset.motion;
    try {
      await loop.decode();
      still.replaceWith(loop);
    } catch {
      // If the animation fails, the original still stays visible and draggable.
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) {
      video.pause();
      return;
    }
    if (video.dataset.src) {
      video.src = video.dataset.src;
      delete video.dataset.src;
      collage.querySelectorAll('img[data-motion]').forEach(startLoop);
    }
    video.play().catch(() => {});
  });

  const startMotion = () => observer.observe(collage);

  // One reveal for every object, including the poster for the looping video.
  const images = [...collage.querySelectorAll('img'), poster];
  Promise.allSettled(images.map(image => image.decode())).then(() => {
    collage.classList.add('media-ready');
    // Start looping motion downloads after window load so the tab finishes loading immediately.
    if (typeof window !== 'undefined' && typeof addEventListener === 'function' && document.readyState && document.readyState !== 'complete') {
      addEventListener('load', () => setTimeout(startMotion, 0), { once: true });
    } else {
      startMotion();
    }
  });
})();
