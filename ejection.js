const photoEjection = (() => {
  const paper = document.getElementById('paper');
  const stage = document.getElementById('ejectionStage');
  const film = document.getElementById('ejectionFilm');
  const camera = document.querySelector('#ejectionCamera img');
  const skip = document.getElementById('skipEjection');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let current = null;
  let timer = 0;

  function inPhotoView() {
    return !document.hidden && document.body.dataset.view === 'photo';
  }

  function finish(request, showStill = false) {
    if (!request || current !== request) return;
    current = null;
    clearTimeout(timer);
    if (document.activeElement === skip) {
      document.getElementById('uploadBtn').focus({preventScroll:true});
    }
    stage.hidden = true;
    film.replaceChildren();
    try {
      if (showStill && !request.presented && inPhotoView()) request.onPresent(false);
    } finally {
      request.onDone();
    }
  }

  function stop() {
    finish(current);
  }

  async function play(preview, caption, {onPresent = () => {}, onDone = () => {}} = {}) {
    stop();
    const request = {onPresent, onDone, presented:false};
    current = request;
    try {
      if (reduce.matches || !inPhotoView()) return;
      if (typeof camera.decode === 'function') {
        timer = setTimeout(() => finish(request, true), 3000);
        await camera.decode();
      }
      if (current !== request || !inPhotoView() || reduce.matches || !camera.naturalWidth) return;
      clearTimeout(timer);
      // Check the film animation before changing the booth from the fountain
      // to Mini proportions. All these changes reach the screen in one paint.
      stage.hidden = false;
      const travel = film.getAnimations?.()[0];
      if (!travel) return;
      request.presented = true;
      onPresent(true);
      if (current !== request) return;
      film.replaceChildren(exportMiniPrint(preview, caption));
      const rect = paper.getBoundingClientRect();
      const viewportHeight = document.documentElement.clientHeight;
      if (rect.top < 56 || rect.bottom > viewportHeight - 12) {
        const fits = rect.height <= viewportHeight - 112;
        paper.scrollIntoView({block: fits ? 'center' : 'start', behavior:'instant'});
      }
      timer = setTimeout(() => finish(request), 3400);
      await travel.finished;
    } catch {
      // A missing camera image or a cancelled animation can show the same print.
    } finally {
      finish(request, true);
    }
  }

  skip.addEventListener('click', stop);
  reduce.addEventListener('change', event => { if (event.matches) finish(current, true); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !stage.hidden) { event.preventDefault(); stop(); }
  });
  const booth = document.getElementById('photoMain');
  for (const type of ['pointerdown', 'click', 'input']) {
    booth.addEventListener(type, event => {
      if (!stage.hidden && !stage.contains(event.target)) stop();
    }, true);
  }
  return {play, stop, get active() { return !stage.hidden; }};
})();
