/* Each paper silhouette has its own hinge on the lower page. */
(() => {
  const DURATION = 4.3;
  const W = 400;
  const HALF = W * .6;
  const FLOOR = 54;
  const cos = Math.cos(FLOOR * Math.PI / 180);
  const sin = Math.sin(FLOOR * Math.PI / 180);
  const art = './assets/sealed-letter/';
  const layers = [
    { name: 'ridge', width: 372, height: 128, depth: .055, x: 0 },
    { name: 'town', width: 360, height: 132, depth: .20, x: 0 },
    { name: 'fountain', width: 79, height: 110, depth: .49, x: 13 }
  ];
  const paperArt = {
    ridge: '<i class="letter-ridge-far"></i><i class="letter-ridge-near"></i>',
    town: ['left','right'].map(side => `<span class="letter-town-wing wing-${side}"><img src="${art}town-fold25.webp" alt=""></span>`).join(''),
    fountain: `<img src="${art}fountain-fold25.webp" alt="">`
  };
  const stars = [[9,16,18],[23,35,11],[36,10,13],[53,23,18],[68,12,11],[78,34,13],[88,19,10],[16,45,10]];
  const clamp = value => Math.max(0, Math.min(1, value));
  function smooth(value) {
    const t = clamp(value);
    return t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
  }
  const easeOut = value => 1 - (1 - clamp(value)) ** 3;
  function spring(value) {
    const t = clamp(value) - 1;
    return 1 + 2.25 * t ** 3 + 1.25 * t ** 2;
  }

  window.createSealedLetter = function (host, {onOpen, onFinished}) {
    host.classList.add('letter-host');
    host.innerHTML = `
      <div class="letter-perspective">
        <div class="letter-world">
          <div class="letter-envelope letter-group">
            <img class="letter-shell" src="${art}lace-envelope27.webp" alt="">
            <div class="letter-photo" aria-hidden="true"><img src="${art}fountain-note27.webp" alt=""></div>
            <div class="letter-rose" aria-hidden="true"><span>致奈奈</span></div>
            <img class="letter-front" src="${art}lace-envelope27.webp" alt="">
            <button class="letter-open-button" aria-label="抽出写给奈奈的粉色卡片，打开生日贺卡" type="button"></button>
          </div>
          <div class="letter-card-shadow" aria-hidden="true"></div>
          <div class="letter-card letter-group" aria-hidden="true">
            <div class="letter-lid letter-group">
              <div class="letter-sky letter-sheet letter-panel">
                ${stars.map(([x,y,w],i) => `<i class="letter-paper-star" style="left:${x}%;top:${y}%;width:${w}px;height:${w}px"><img src="${art}star-${i%5}.webp" alt=""></i>`).join('')}
              </div>
              <div class="letter-cover letter-sheet letter-panel"><div class="letter-cover-insert"><span>致奈奈</span></div></div>
            </div>
            ${layers.map(ly=>`<div class="letter-cutout letter-cutout-${ly.name}" style="left:${ly.x-ly.width/2}px;top:-${ly.height}px;width:${ly.width}px;height:${ly.height}px;--cut-width:${ly.width}px">${paperArt[ly.name]}</div>`).join('')}
            <div class="letter-floor letter-group">
              <div class="letter-message letter-sheet letter-panel"><i class="letter-square"></i><span>奈奈，生日快乐～</span></div>
              <div class="letter-bottom letter-sheet letter-panel"></div>
            </div>
          </div>
        </div>
      </div>
      <p class="letter-open-hint" aria-hidden="true">轻点粉色卡片，打开贺卡</p>`;
    const find = selector => host.querySelector(selector);
    const perspective = find('.letter-perspective');
    const world = find('.letter-world');
    const env = find('.letter-envelope');
    const insert = find('.letter-rose');
    const button = find('.letter-open-button');
    const card = find('.letter-card');
    const lid = find('.letter-lid');
    const shadow = find('.letter-card-shadow');
    const message = find('.letter-message span');
    const cutouts = [...host.querySelectorAll('.letter-cutout')];
    const sheet = new Image();
    sheet.onload = () => host.classList.add('letter-stock-loaded');
    sheet.src = art + 'sheet.webp';
    host.querySelectorAll('.letter-cutout img, .letter-paper-star img').forEach(img => {
      const ready = () => {
        if (img.naturalWidth) {
          const part = img.closest('.letter-cutout, .letter-paper-star');
          part.classList.add('has-art');
        }
      };
      img.addEventListener('load', ready, { once: true });
      ready();
    });

    let raf = 0, time = 0, started = 0;
    let done = false, scale = 1, stageHeight = 660;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function draw(t) {
      const lift = smooth(t / 1.28);
      const exit = smooth((t - .82) / 1.18);
      const transfer = smooth((t - 1.44) / .38);
      const turn = smooth((t - 1.8) / .85);
      const tip = smooth((t - 2.4) / .65);
      const open = smooth((t - 2.9) / .62);
      const drop = exit * (stageHeight / scale / 2 + 235);
      env.style.transform = `translateY(${drop}px)`;
      env.style.visibility = exit === 1 ? 'hidden' : 'visible';
      host.style.setProperty('--stationery-light', 1 - smooth((t - 1.7) / .9));
      // The front pocket masks the insert until it clears the paper lip.
      // Counter the sleeve's downward travel to leave the lifted card in hand.
      insert.style.transform = `translate(${-56*lift}px,${-76*lift-drop}px) rotate(${9*(1-lift)}deg) scale(${1+.12*lift})`;
      insert.style.opacity = 1 - transfer;
      card.style.visibility = transfer > 0 ? 'visible' : 'hidden';
      card.style.opacity = transfer;
      const end = HALF * .5 * (1 - cos) + HALF * .02;
      const y = -38 + (end + 38) * (.55 * tip + .45 * open);
      // A closed book is 400 × 240. Turn it from portrait into landscape
      // about its centre, then bring its lower-page hinge forward to open.
      card.style.transform=`translate3d(0,${y}px,${turn*W*.05}px) rotateZ(${-90*(1-turn)}deg) scale3d(${.684+.316*turn},${.896+.104*turn},1) translateY(${-HALF*.5*(1-tip)}px) rotateX(${-FLOOR*(1-tip)}deg) rotateY(${-5*open}deg)`;
      lid.style.transform=`rotateX(${(FLOOR-180)*(1-open)}deg) translateZ(-1.5px)`;
      layers.forEach((ly, i) => {
        const rise = Math.min(spring((t - 2.99 - i * .16) / .70), open);
        const foot = ly.depth * HALF;
        cutouts[i].style.transform=`translate3d(0,${foot*cos}px,${1+foot*sin}px) rotateX(${-(1-rise)*(180-FLOOR)}deg)`;
        cutouts[i].style.opacity = clamp(rise / .08);
        if (ly.name === 'town') {
          cutouts[i].style.setProperty('--left-fold', `${10+49*(1-rise)}deg`);
          cutouts[i].style.setProperty('--right-fold', `${-16-49*(1-rise)}deg`);
        }
      });
      shadow.style.opacity = .18 * tip;
      host.style.setProperty('--paper-stars', easeOut((t - 3.4) / .6));
      message.style.opacity = easeOut((t - 3.5) / .55);
    }
    function measure() {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      stageHeight = height;
      scale = Math.min(520, width * .80, height * .64) / W;
      host.style.setProperty('--hint-offset', `${222*scale + 18 - Math.min(26, height*.035)}px`);
      perspective.style.perspective = `${W * scale * 4.4}px`;
      world.style.transform = `translateY(${-Math.min(26, height * .035)}px) scale3d(${scale},${scale},${scale}) rotateX(-4deg)`;
      draw(time);
    }
    function finish() {
      if (done) return;
      cancelAnimationFrame(raf);
      raf = 0;
      done = true;
      time = DURATION;
      host.dataset.letterState = 'open';
      button.disabled = true;
      draw(time);
      onFinished();
    }
    function tick(now) {
      time = Math.min(DURATION, (now - started) / 1000);
      if (time >= DURATION) return finish();
      draw(time);
      raf = requestAnimationFrame(tick);
    }
    function play() {
      if (raf || done) return;
      measure();
      host.dataset.letterState = 'opening';
      button.disabled = true;
      if (reduced.matches) return finish();
      started = performance.now();
      raf = requestAnimationFrame(tick);
    }
    function reset() {
      cancelAnimationFrame(raf);
      raf = 0;
      time = 0;
      done = false;
      host.dataset.letterState = 'sealed';
      button.disabled = false;
      measure();
      draw(0);
    }
    button.addEventListener('click', onOpen);
    new ResizeObserver(measure).observe(host);
    reset();
    return { play, finish, reset };
  };
})();
