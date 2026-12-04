// Mobile devices without WebGL use transparent exposures of the same fountain.
// Both exposures include the contact shadow, while the plaza stays stationary.
(() => {
  let plaza, portrait, wide, loading;
  function load(path) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('无法加载喷泉图层'));
      image.src = 'assets/' + path;
    });
  }

  window.prepareFountainFallbackLayers = () => {
    if (!loading) {
      loading = Promise.all([
        load('clock-square23.jpg').then(image => { plaza = image; }),
        load('fountain-layer-portrait.webp').then(image => { portrait = image; }),
        load('fountain-layer-wide.webp').then(image => { wide = image; })
      ]).catch(error => { loading = null; throw error; });
    }
    return loading;
  };

  window.drawAdjustedFountainFallback = (context, plate, width, height, scale, lift) => {
    const sprite = width > height ? wide : portrait;
    if (!sprite || !plaza || !plate.naturalWidth) return false;
    const plateAspect = sprite.naturalWidth / sprite.naturalHeight;
    const fit = Math.max(width / sprite.naturalWidth, height / sprite.naturalHeight);
    const w = sprite.naturalWidth * fit, h = sprite.naturalHeight * fit;
    const x = (width - w) / 2, y = (height - h) / 2;
    // Use the same plaza crop and projected basin footing as the 3D camera.
    const sourceW = Math.min(plaza.naturalWidth, plaza.naturalHeight * plateAspect);
    const sourceH = sourceW / plateAspect;
    const sourceX = (plaza.naturalWidth - sourceW) * .55;
    const sourceY = (plaza.naturalHeight - sourceH) / 2;
    const anchorX = (.5 - .03372 / plateAspect) * w;
    const anchorY = .86763 * h;
    context.save();
    context.beginPath();
    context.rect(0, 0, width, height);
    context.clip();
    context.drawImage(plaza, sourceX, sourceY, sourceW, sourceH, x, y, w, h);
    context.drawImage(sprite, x + anchorX * (1 - scale),
      y + anchorY * (1 - scale) - lift * height, w * scale, h * scale);
    context.restore();
    return true;
  };
})();
