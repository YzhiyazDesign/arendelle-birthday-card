// The mini film is 54 × 86 mm with a 46 × 62 mm image.
const MINI_PRINT_PIXELS_PER_MM = 16;

function exportMiniPrint(photo, caption = '这一次，我们拍到了。') {
  const unit = MINI_PRINT_PIXELS_PER_MM;
  const paper = document.createElement('canvas');
  paper.width = 54 * unit;
  paper.height = 86 * unit;
  const ctx = paper.getContext('2d');
  ctx.scale(unit, unit);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 54, 86);
  ctx.drawImage(photo, 4, 4, 46, 62);

  ctx.fillStyle = '#4b6075';
  ctx.font = '2.85px KaiTi, STKaiti, serif';
  ctx.fillText(caption, 4, 75);
  ctx.fillStyle = '#5e7083';
  ctx.font = '1.55px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillText('Arendelle · a little moment for you', 4, 79);

  ctx.translate(47, 76);
  ctx.strokeStyle = '#9cadc4';
  ctx.lineWidth = .12;
  ctx.beginPath();
  for (let axis = 0; axis < 4; axis++) {
    const angle = axis * Math.PI / 4;
    const dx = Math.cos(angle) * 1.55;
    const dy = Math.sin(angle) * 1.55;
    ctx.moveTo(-dx, -dy);
    ctx.lineTo(dx, dy);
  }
  ctx.stroke();
  return paper;
}

async function exportMiniPrintBlob(photo) {
  const paper = exportMiniPrint(photo);
  const png = await new Promise((resolve, reject) => {
    paper.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
  });
  // Tell print software the intended physical size. Canvas encoders may
  // write a default pHYs chunk or omit it. Leave the compressed pixels intact.
  const density = new Uint8Array(21);
  const fields = new DataView(density.buffer);
  fields.setUint32(0, 9); // data length
  density.set([112, 72, 89, 115], 4); // pHYs
  fields.setUint32(8, MINI_PRINT_PIXELS_PER_MM * 1000);
  fields.setUint32(12, MINI_PRINT_PIXELS_PER_MM * 1000);
  density[16] = 1; // metre
  let crc = 0xffffffff;
  for (const byte of density.subarray(4, 17)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  fields.setUint32(17, ~crc);

  const chunks = new DataView(await png.arrayBuffer());
  for (let offset = 8; offset + 12 <= chunks.byteLength;) {
    const length = chunks.getUint32(offset);
    const type = chunks.getUint32(offset + 4);
    const next = offset + length + 12;
    if (type === 0x70485973 || type === 0x49444154) { // pHYs or first IDAT
      const rest = type === 0x70485973 ? next : offset;
      return new Blob([png.slice(0, offset), density, png.slice(rest)], {type: 'image/png'});
    }
    offset = next;
  }
  throw new Error('PNG image data is missing');
}
