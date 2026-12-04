/* Whole-photo processing for still images. Camera frames use their own mirrored path. */
function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function dimensions(image) {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!(width > 0 && height > 0)) throw new Error('Invalid image dimensions');
  return {width, height};
}

function fit(width, height, limit) {
  const scale = Math.min(1, limit / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

export function createUploadInput(image) {
  const {width, height} = dimensions(image);
  const source = canvasOf(...fit(width, height, 768));
  const context = source.getContext('2d');
  // An opaque neutral backing also supports transparent PNG input.
  context.fillStyle = '#c5c5c5';
  context.fillRect(0, 0, source.width, source.height);
  context.drawImage(image, 0, 0, source.width, source.height);
  return source;
}

function readConfidence(mask, width, height) {
  const output = new Uint8ClampedArray(width * height);
  if (mask.data && mask.data.length === mask.width * mask.height) {
    const gain = mask.data instanceof Float32Array ? 255 : 1;
    for (let y = 0; y < height; y++) {
      const sy = Math.max(0, Math.min(mask.height - 1, (y + .5) * mask.height / height - .5));
      const y0 = Math.floor(sy), y1 = Math.min(mask.height - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < width; x++) {
        const sx = Math.max(0, Math.min(mask.width - 1, (x + .5) * mask.width / width - .5));
        const x0 = Math.floor(sx), x1 = Math.min(mask.width - 1, x0 + 1), fx = sx - x0;
        const row0 = mask.data[y0 * mask.width + x0] * (1 - fx) + mask.data[y0 * mask.width + x1] * fx;
        const row1 = mask.data[y1 * mask.width + x0] * (1 - fx) + mask.data[y1 * mask.width + x1] * fx;
        output[y * width + x] = ((1 - fy) * row0 + fy * row1) * gain;
      }
    }
    return output;
  }
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(mask, 0, 0, width, height);
  const rgba = context.getImageData(0, 0, width, height).data;
  for (let i = 0; i < output.length; i++) output[i] = rgba[i * 4 + 3];
  return output;
}

// Grow through soft edges, but select the subject by its confident interior.
// The same walk labels all fragments so unrelated background blobs can be dropped.
function findSubject(alpha, width, height) {
  const labels = new Int32Array(alpha.length);
  const queue = new Int32Array(alpha.length);
  const parts = [];
  let main = null;
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < 31 || labels[i]) continue;
    const id = parts.length + 1;
    const part = {id, left: width, right: 0, top: height, bottom: 0, solid: 0, weight: 0};
    let front = 0, back = 1;
    queue[0] = i;
    labels[i] = id;
    while (front < back) {
      const current = queue[front++];
      const x = current % width, y = Math.floor(current / width);
      part.left = Math.min(part.left, x); part.right = Math.max(part.right, x);
      part.top = Math.min(part.top, y); part.bottom = Math.max(part.bottom, y);
      part.weight += alpha[current];
      if (alpha[current] >= 153) part.solid++;
      const left = Math.max(x - 1, 0), right = Math.min(x + 1, width - 1);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = left; nx <= right; nx++) {
          const neighbor = ny * width + nx;
          if (alpha[neighbor] < 31 || labels[neighbor]) continue;
          labels[neighbor] = id;
          queue[back++] = neighbor;
        }
      }
    }
    parts.push(part);
    if (!main || part.solid > main.solid) main = part;
  }
  if (!main || main.solid < Math.max(25, alpha.length * .0017) ||
      main.solid > alpha.length * .997 || main.bottom - main.top < height * .085) return null;

  const keep = new Uint8Array(parts.length + 1);
  keep[main.id] = 1;
  const bounds = {left: main.left, right: main.right, top: main.top, bottom: main.bottom};
  const maxGap = Math.max(2, Math.round((main.bottom - main.top + 1) * .034));
  // Preserve, for example, a shoe separated from a trouser cuff by a few
  // ambiguous pixels. Never grow a chain through multiple background fragments.
  for (const part of parts) {
    if (part === main || !part.solid || part.weight < 510 || part.solid > main.solid * .15) continue;
    const dx = Math.max(0, main.left - part.right - 1, part.left - main.right - 1);
    const dy = Math.max(0, main.top - part.bottom - 1, part.top - main.bottom - 1);
    if (dx * dx + dy * dy > maxGap * maxGap) continue;
    keep[part.id] = 1;
    bounds.left = Math.min(bounds.left, part.left); bounds.right = Math.max(bounds.right, part.right);
    bounds.top = Math.min(bounds.top, part.top); bounds.bottom = Math.max(bounds.bottom, part.bottom);
  }
  return {labels, keep, bounds};
}

function refineEdges(color, matte, width, height, step) {
  const offsets = [[-step,0],[step,0],[0,-step],[0,step],[-step,-step],[step,-step],[-step,step],[step,step]];
  let left = width, right = -1, top = height, bottom = -1;
  for (let i = 0; i < width * height; i++) {
    const at = i * 4;
    let opacity = matte[at + 3];
    if (opacity > 2 && opacity < 253) {
      // Joint bilateral refinement transfers the soft model edge to the
      // higher-resolution source photo while retaining partial hair coverage.
      const x = i % width, y = Math.floor(i / width);
      let weighted = opacity * 1.8, total = 1.8;
      for (const [dx,dy] of offsets) {
        const sx = x + dx, sy = y + dy;
        if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;
        const near = (sy * width + sx) * 4;
        const dr = color[at] - color[near], dg = color[at+1] - color[near+1], db = color[at+2] - color[near+2];
        const weight = 1 / (1 + (dr*dr + dg*dg + db*db) / 1250);
        total += weight; weighted += weight * matte[near + 3];
      }
      opacity = weighted / total;
    }
    color[at + 3] = Math.round(color[at + 3] * opacity / 255);
    if (color[at + 3] > 0) {
      const x = i % width, y = Math.floor(i / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = y;
    }
  }
  if (right < left) return null;
  return {x: left, y: top, width: right - left + 1, height: bottom - top + 1};
}

// The mask must describe the entire input frame. A single-channel confidence
// plane in [0,1] (Float32Array) or [0,255] (bytes) is also accepted.
export function extractUploadCutout(image, mask) {
  if (!mask) return null;
  const photo = dimensions(image);
  // Keep the input aspect ratio even when a network outputs a square mask.
  const [width,height] = fit(photo.width, photo.height, 512);
  const alpha = readConfidence(mask, width, height);
  const subject = findSubject(alpha, width, height);
  if (!subject) return null;
  const {labels, keep, bounds} = subject;
  const left = Math.max(0, bounds.left - 2), top = Math.max(0, bounds.top - 2);
  const sw = Math.min(width, bounds.right + 3) - left, sh = Math.min(height, bounds.bottom + 3) - top;
  const small = canvasOf(sw, sh), sc = small.getContext('2d');
  const pixels = sc.createImageData(sw, sh);
  const bottomBand = height - Math.max(1, Math.ceil(height * .01));
  let bottomPixels = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const index = (y + top) * width + x + left;
    if (!keep[labels[index]]) continue;
    if (top + y >= bottomBand && alpha[index] >= 153) bottomPixels++;
    // Class confidence is not physical transparency. A broadly supported skin
    // or fabric patch can score only 0.45–0.65 even after a close second pass.
    // Preserve the full feather where the confidence falls off around a hair
    // or fingertip, and make the interior of a coherent limb solid sooner.
    const px = left + x, py = top + y;
    const support = Math.min(alpha[index - Math.min(px, 2)], alpha[index + Math.min(width - 1 - px, 2)],
      alpha[index - width * Math.min(py, 2)], alpha[index + width * Math.min(height - 1 - py, 2)]);
    const core = Math.max(0, Math.min(1, (support - 38) / 69));
    const range = 192 - 85 * core * core * (3 - 2 * core);
    const t = Math.max(0, Math.min(1, (alpha[index] - 30) / range));
    pixels.data[(y * sw + x) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
  }
  sc.putImageData(pixels, 0, 0);
  const rx = photo.width / width, ry = photo.height / height;
  const output = canvasOf(...fit(sw * rx, sh * ry, 1600));
  const context = output.getContext('2d', {willReadFrequently:true});
  context.drawImage(small, 0, 0, output.width, output.height);
  const matte = context.getImageData(0, 0, output.width, output.height).data;
  context.clearRect(0, 0, output.width, output.height);
  context.drawImage(image, left * rx, top * ry, sw * rx, sh * ry, 0, 0, output.width, output.height);
  const fullColor = context.getImageData(0, 0, output.width, output.height);
  output.visibleBounds = refineEdges(fullColor.data, matte, output.width, output.height, Math.max(1,Math.round(output.height / sh)));
  if (!output.visibleBounds) return null;
  context.putImageData(fullColor, 0, 0);
  // A broad cutout touching the source bottom is often a cropped upper body.
  output.dataset.bottomClipped = String(bottomPixels >= Math.max(2, sw * .015));
  if (output.dataset.bottomClipped === 'false') {
    // Locate the shoe contact from the matte, including asymmetric poses.
    // One small pass here keeps photo compositing free of per-frame pixel reads.
    let floor = -1, minX = output.width, maxX = -1;
    const footBand = Math.max(2, Math.round(output.height * .025));
    for (let y = output.height - 1; y >= 0 && (floor < 0 || y >= floor - footBand); y--) {
      let rowStart = output.width, rowEnd = -1;
      for (let x = 0; x < output.width; x++) {
        if (fullColor.data[(y * output.width + x) * 4 + 3] < 180) continue;
        rowStart = Math.min(rowStart, x); rowEnd = x;
      }
      if (rowEnd - rowStart < 1) continue;
      if (floor < 0) floor = y;
      minX = Math.min(minX, rowStart); maxX = Math.max(maxX, rowEnd);
    }
    if (floor >= 0 && maxX - minX < output.width * .80) {
      output.footContact = {x: (minX + maxX + 1) / (2 * output.width),
        y: (floor + .5) / output.height, width: (maxX - minX + 1) / output.width};
    }
  }
  return output;
}
