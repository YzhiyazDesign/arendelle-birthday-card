// Stills only: model, WASM and the Tasks module are first requested on photo selection.
const assets = new URL('./assets/full-body/', import.meta.url);
let taskPromise = null;

async function createTask() {
  const {FilesetResolver, ImageSegmenter} = await import('./assets/full-body/vision.js');
  const files = await FilesetResolver.forVisionTasks(new URL('wasm', assets).href);
  const segmenter = await ImageSegmenter.createFromOptions(files, {
    baseOptions: {modelAssetPath: new URL('deeplab_v3.tflite', assets).href, delegate: 'CPU'},
    runningMode: 'IMAGE',
    outputConfidenceMasks: true,
    outputCategoryMask: false
  });
  const personIndex = segmenter.getLabels().indexOf('person');
  if (personIndex < 0) {
    segmenter.close();
    throw new Error('Full-body segmentation model is missing its person label');
  }
  return {segmenter, personIndex};
}

function infer(canvas, rect, {segmenter, personIndex}) {
  // All 21 class planes are allocated at the inference canvas resolution.
  const scale = Math.min(1, 384 / Math.max(rect.width, rect.height));
  const sample = document.createElement('canvas');
  sample.width = Math.max(1, Math.round(rect.width * scale));
  sample.height = Math.max(1, Math.round(rect.height * scale));
  const ctx = sample.getContext('2d');
  ctx.drawImage(canvas, rect.x, rect.y, rect.width, rect.height, 0, 0, sample.width, sample.height);
  let confidence;
  try {
    segmenter.segment(sample, result => {
      // This model specifies a softmax in SEGMENTER_METADATA. Copy only the
      // person plane before MediaPipe frees every borrowed mask after the callback.
      const mask = result.confidenceMasks?.[personIndex];
      if (!mask) throw new Error('Full-body segmentation returned no person plane');
      confidence = {width: mask.width, height: mask.height, data: mask.getAsFloat32Array().slice()};
    });
  } finally {
    sample.width = sample.height = 1;
  }
  if (!confidence) throw new Error('Full-body segmentation returned no result');
  return confidence;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Choose the largest connected confident interior and measure its entire soft
// outline. A few small background predictions must not determine the crop.
function getSubject(mask) {
  const {width, height, data} = mask;
  const visited = new Uint8Array(data.length);
  const queue = new Int32Array(data.length);
  let best;
  for (let start = 0; start < data.length; start++) {
    if (visited[start] || data[start] < .125) continue;
    const part = {left: width, top: height, right: 0, bottom: 0, reliable: 0, mass: 0, momentX: 0};
    let head = 0, tail = 1;
    queue[0] = start;
    visited[start] = 1;
    while (head < tail) {
      const i = queue[head++], x = i % width, y = Math.floor(i / width);
      part.left = Math.min(part.left, x);
      part.top = Math.min(part.top, y);
      part.right = Math.max(part.right, x + 1);
      part.bottom = Math.max(part.bottom, y + 1);
      part.mass += data[i];
      part.momentX += (x + .5) * data[i];
      if (data[i] >= .65) part.reliable++;
      for (let ny = Math.max(0, y-1); ny <= Math.min(height-1, y+1); ny++) {
        for (let nx = Math.max(0, x-1); nx <= Math.min(width-1, x+1); nx++) {
          const next = ny * width + nx;
          if (!visited[next] && data[next] >= .125) {
            visited[next] = 1;
            queue[tail++] = next;
          }
        }
      }
    }
    if (!best || part.reliable > best.reliable) best = part;
  }
  if (!best || best.reliable < Math.max(24, data.length * .0017) ||
      best.bottom - best.top < height * .085) return null;
  return best;
}

function portraitRegion(mask, canvas, subject) {
  const sx = canvas.width / mask.width, sy = canvas.height / mask.height;
  const subjectHeight = (subject.bottom - subject.top) * sy;
  // A loose crop gives the network context on both sides of an outstretched
  // arm. The weighted centre is less sensitive to a single stray soft edge.
  const wide = Math.max((subject.right - subject.left) * sx * 2.2, subjectHeight * .87);
  const width = Math.min(canvas.width, Math.ceil(wide));
  const height = Math.min(canvas.height, Math.ceil(subjectHeight * 1.2));
  if (width * height > canvas.width * canvas.height * .82) return null;
  const x = clamp(Math.round(subject.momentX / subject.mass * sx - width/2), 0, canvas.width-width);
  const y = clamp(Math.round((subject.top + subject.bottom) * .5 * sy - height/2), 0, canvas.height-height);
  return {x, y, width, height};
}

function sampleAt(mask, x, y) {
  const px = clamp(x * mask.width - .5, 0, mask.width-1);
  const py = clamp(y * mask.height - .5, 0, mask.height-1);
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = Math.min(x0+1, mask.width-1), y1 = Math.min(y0+1, mask.height-1);
  const dx = px-x0, dy = py-y0, {data, width} = mask;
  const a = data[y0*width+x0] * (1-dx) + data[y0*width+x1] * dx;
  const b = data[y1*width+x0] * (1-dx) + data[y1*width+x1] * dx;
  return a * (1-dy) + b * dy;
}

function projectRegion(canvas, coarse, region, refined) {
  const scale = Math.min(1, 640 / Math.max(canvas.width, canvas.height));
  const width = Math.max(1, Math.round(canvas.width * scale));
  const height = Math.max(1, Math.round(canvas.height * scale));
  const data = new Float32Array(width * height);
  const xScale = canvas.width / width, yScale = canvas.height / height;
  const left = Math.max(0, Math.ceil(region.x / xScale - .5));
  const top = Math.max(0, Math.ceil(region.y / yScale - .5));
  const right = Math.min(width, Math.ceil((region.x+region.width) / xScale - .5));
  const bottom = Math.min(height, Math.ceil((region.y+region.height) / yScale - .5));
  let seeds = 0, confirmed = 0;
  for (let y = top; y < bottom; y++) {
    const sourceY = (y+.5) * yScale, v = (sourceY-region.y) / region.height;
    for (let x = left; x < right; x++) {
      const sourceX = (x+.5) * xScale, u = (sourceX-region.x) / region.width;
      const p = sampleAt(refined, u, v);
      data[y*width+x] = p;
      if (!(y % 4 || x % 4) && sampleAt(coarse, sourceX/canvas.width, sourceY/canvas.height) >= .65) {
        seeds++;
        if (p >= .45) confirmed++;
      }
    }
  }
  // If the second pass latched onto a different object, keep the first result.
  return confirmed >= Math.max(1, seeds * .35) ? {width, height, data} : coarse;
}

// The full-body model provides semantic context, while the selfie model can
// separate hair and hands at a larger scale. Fade the second mask out at the
// lower edge of its crop so it cannot clip the skirt, trousers or shoes.
async function addUpperBody(canvas, mask, region, refineUpper) {
  const height = Math.max(1, Math.round(region.height * .57));
  const scale = Math.min(1, 512 / Math.max(region.width, height));
  const input = document.createElement('canvas');
  input.width = Math.max(1, Math.round(region.width * scale));
  input.height = Math.max(1, Math.round(height * scale));
  const ctx = input.getContext('2d', {willReadFrequently:true});
  ctx.drawImage(canvas, region.x, region.y, region.width, height, 0, 0, input.width, input.height);
  try {
    const matte = await refineUpper(input);
    if (!matte) return;
    ctx.clearRect(0, 0, input.width, input.height);
    ctx.drawImage(matte, 0, 0, input.width, input.height);
    const alpha = ctx.getImageData(0, 0, input.width, input.height).data;
    const sx = canvas.width / mask.width, sy = canvas.height / mask.height;
    const x0 = Math.max(0, Math.ceil(region.x / sx - .5));
    const y0 = Math.max(0, Math.ceil(region.y / sy - .5));
    const x1 = Math.min(mask.width, Math.ceil((region.x+region.width) / sx - .5));
    const y1 = Math.min(mask.height, Math.ceil((region.y+height) / sy - .5));
    const fused = mask.data.slice();
    let seeds = 0, agreed = 0;
    for (let y = y0; y < y1; y++) {
      const v = ((y+.5)*sy - region.y) / height;
      const row = Math.min(input.height-1, Math.floor(v*input.height)) * input.width;
      const weight = .88 * Math.min(1, (1-v)/.12);
      for (let x = x0; x < x1; x++) {
        const u = ((x+.5)*sx - region.x) / region.width;
        const index = y*mask.width+x, p = mask.data[index];
        const q = alpha[(row + Math.min(input.width-1, Math.floor(u*input.width)))*4 + 3] / 255;
        if (p > .8) { seeds++; if (q > .5) agreed++; }
        fused[index] = p*(1-weight) + weight*q*clamp((p-.015)/.12, 0, 1);
      }
    }
    if (seeds && agreed > seeds*.4) mask.data = fused;
  } finally {
    input.width = input.height = 1;
  }
}

// Sample reliable foreground/background colours in overlapping height bands.
// Hair, dresses and shoes can each have a very different colour distribution.
function colorProbabilities(colors, mask) {
  const {width, height, data} = mask;
  let left = width, right = -1, top = height, bottom = -1;
  for (let i = 0; i < data.length; i++) {
    if (data[i] < .45) continue;
    const x = i % width, y = Math.floor(i / width);
    left = Math.min(left,x); right = Math.max(right,x);
    top = Math.min(top,y); bottom = Math.max(bottom,y);
  }
  if (right <= left || bottom <= top) return data;
  const pad = Math.ceil((bottom-top)*.08);
  left = Math.max(0,left-pad); top = Math.max(0,top-pad);
  right = Math.min(width-1,right+pad); bottom = Math.min(height-1,bottom+pad);

  const bands = 8, binCount = 4096;
  let hist = new Float32Array(bands*2*binCount);
  const totals = new Float32Array(bands*2);
  const distanceWeight = Array.from({length:bands}, (_,d) => Math.exp(-1.9*d));
  const bandAt = y => Math.min(bands-1, Math.floor((y-top)*bands/(bottom-top+1)));
  const colorBin = i => (colors[i*4] >> 4)*256 + (colors[i*4+1] >> 4)*16 + (colors[i*4+2] >> 4);
  for (let y = top; y <= bottom; y++) {
    const current = bandAt(y);
    for (let x = left; x <= right; x++) {
      const i = y*width+x, p = data[i], index = colorBin(i);
      if (p >= .04 && p <= .935) continue;
      const group = p > .935 ? 0 : 1;
      for (let band = 0; band < bands; band++) {
        const weight = distanceWeight[Math.abs(current-band)], table = 2*band+group;
        hist[table*binCount+index] += weight;
        totals[table] += weight;
      }
    }
  }
  if (!totals[0] || !totals[1]) return data;
  // Blur by one bin along each RGB axis so similar shades share evidence.
  for (const stride of [1,16,256]) {
    const blurred = new Float32Array(hist.length);
    for (let i = 0; i < hist.length; i++) {
      const axis = Math.floor(i/stride)%16;
      blurred[i] = (2*hist[i] + hist[axis ? i-stride : i] + hist[axis<15 ? i+stride : i])*.25;
    }
    hist = blurred;
  }
  const probabilities = data.slice();
  for (let y = top; y <= bottom; y++) {
    const fg = bandAt(y)*2, bg = fg+1;
    for (let x = left; x <= right; x++) {
      const i = y*width+x, p = data[i];
      if (p < .01 || p > .995) continue;
      const k = colorBin(i);
      const positive = hist[fg*binCount+k]/totals[fg] + .00009;
      const negative = hist[bg*binCount+k]/totals[bg] + .00009;
      const evidence = clamp(Math.log(positive/negative), -3.8, 3.8);
      probabilities[i] = 1/(1 + Math.exp(-(1.18*Math.log(p/(1-p)) + evidence)));
    }
  }
  return probabilities;
}

// Propagate reliable labels through neighbouring pixels. Crossing a colour
// edge costs more than moving through skin or fabric of the same shade.
function alignToColorEdges(canvas, mask) {
  const {width, height} = mask;
  const guide = document.createElement('canvas');
  guide.width = width; guide.height = height;
  const ctx = guide.getContext('2d', {willReadFrequently:true});
  ctx.drawImage(canvas, 0, 0, width, height);
  const colors = ctx.getImageData(0, 0, width, height).data;
  guide.width = guide.height = 1;
  const probabilities = colorProbabilities(colors, mask);
  const dx = new Float32Array(probabilities.length), dy = new Float32Array(probabilities.length);
  const fg = new Float32Array(probabilities.length), bg = new Float32Array(probabilities.length);
  function crossingCost(a,b) {
    const dr = colors[a]-colors[b], dg = colors[a+1]-colors[b+1], db = colors[a+2]-colors[b+2];
    return .7 + .06*(.30*dr*dr + .48*dg*dg + .22*db*db);
  }
  for (let i = 0; i < probabilities.length; i++) {
    const p = probabilities[i], rgba = i*4;
    if (i%width) dx[i] = crossingCost(rgba, rgba-4);
    if (i>=width) dy[i] = crossingCost(rgba, rgba-width*4);
    fg[i] = 75*clamp((.965-p)/.665, 0, 1)**1.4;
    bg[i] = 75*clamp((p-.035)/.665, 0, 1)**1.4;
  }
  for (const distance of [fg,bg]) {
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 1; y < height; y++) for (let x = 1; x < width; x++) {
        const i = y*width+x;
        distance[i] = Math.min(distance[i], distance[i-1]+dx[i], distance[i-width]+dy[i]);
      }
      for (let y = height-2; y >= 0; y--) for (let x = width-2; x >= 0; x--) {
        const i = y*width+x;
        distance[i] = Math.min(distance[i], distance[i+1]+dx[i+1], distance[i+width]+dy[i+width]);
      }
    }
  }
  for (let i = 0; i < probabilities.length; i++) {
    const p = probabilities[i];
    mask.data[i] = (p < .01 || p > .99) ? p : 1/(1 + Math.exp(-(.44*Math.log(p/(1-p)) + (bg[i]-fg[i])/4)));
  }
  return mask;
}

export async function segmentFullBody(canvas, refineUpper) {
  if (!canvas.width || !canvas.height) throw new Error('Empty photo');
  if (!taskPromise) {
    taskPromise = createTask().catch(error => { taskPromise = null; throw error; });
  }
  const task = await taskPromise;
  const full = {x: 0, y: 0, width: canvas.width, height: canvas.height};
  const coarse = infer(canvas, full, task);
  const subject = getSubject(coarse);
  if (!subject) return coarse;
  const region = portraitRegion(coarse, canvas, subject);
  const mask = region ? projectRegion(canvas, coarse, region, infer(canvas, region, task)) : coarse;
  if (refineUpper) {
    try { await addUpperBody(canvas, mask, region || full, refineUpper); }
    catch { /* WebGL selfie refinement is optional on CPU-only devices. */ }
  }
  return alignToColorEdges(canvas, mask);
}
