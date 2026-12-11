(() => {
  const collage=document.querySelector('#moodboard');
  const collageObserver=new IntersectionObserver(entries=>{
    const visible=entries.some(entry=>entry.isIntersecting);
    collage.querySelectorAll('video').forEach(video=>{
      if (!visible) {
        video.pause();
        return;
      }
      if (video.dataset.src) {
        video.src=video.dataset.src;
        delete video.dataset.src;
      }
      video.play().catch(()=>{});
    });
  });
  const poster = new Image();
  poster.src = collage.querySelector('video').poster;
  const images = [...collage.querySelectorAll('img'), poster];
  Promise.allSettled(images.map(image => image.decode())).then(() => {
    collage.classList.add('media-ready');
    collageObserver.observe(collage);
  });
})();
