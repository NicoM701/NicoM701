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

  // One reveal for every object, including the poster for the looping video.
  const images = [...collage.querySelectorAll('img'), poster];
  Promise.allSettled(images.map(image => image.decode())).then(() => {
    collage.classList.add('media-ready');
    observer.observe(collage);
  });
})();
