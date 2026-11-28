// Image conversion, done entirely on this device.
const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));

function pdfFromJpeg(jpeg, w, h) {
  const enc = new TextEncoder(), parts = [], offsets = [];
  let length = 0;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); length += b.length; };
  const obj = (n, ...body) => { offsets[n] = length; add(`${n} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
  // A4 page, turned to match the picture, with the picture centred.
  const [pw, ph] = w > h ? [842, 595] : [595, 842];
  const k = Math.min(pw / w, ph / h), dw = (w * k).toFixed(2), dh = (h * k).toFixed(2);
  const draw = `q ${dw} 0 0 ${dh} ${((pw - w * k) / 2).toFixed(2)} ${((ph - h * k) / 2).toFixed(2)} cm /I Do Q`;
  add('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`);
  obj(4, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>\nstream\n`, jpeg, '\nendstream');
  obj(5, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
  const xref = length;
  add('xref\n0 6\n0000000000 65535 f \n' + offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
  add(`trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

async function fixImage(file, type, maxBytes, maxSide) {
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { throw new Error('This browser cannot read that image. HEIC and some other formats are not supported.'); }
  if (bmp.width * bmp.height > 60e6) { bmp.close(); throw new Error('This image is too large to process safely.'); }
  const pdf = type === 'application/pdf', mime = pdf ? 'image/jpeg' : type;
  const canvas = document.createElement('canvas');
  let scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  try {
    for (let round = 0; round < 14; round++) {
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const g = canvas.getContext('2d');
      if (mime === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); }
      g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const wrap = async q => {
        const b = await toBlob(canvas, mime, q);
        return pdf ? pdfFromJpeg(new Uint8Array(await b.arrayBuffer()), canvas.width, canvas.height) : b;
      };
      let best = await wrap(0.92);
      if (best.size <= maxBytes) return { blob: best, width: canvas.width, height: canvas.height };
      if (mime !== 'image/png') {
        // Try the lowest quality first: if that is too big, only a smaller picture can fit.
        best = await wrap(0.4);
        if (best.size <= maxBytes) {
          let lo = 0.4, hi = 0.92;
          for (let i = 0; i < 4; i++) {
            const mid = (lo + hi) / 2, b = await wrap(mid);
            if (b.size <= maxBytes) { best = b; lo = mid; } else hi = mid;
          }
          return { blob: best, width: canvas.width, height: canvas.height };
        }
      }
      // File size roughly follows pixel count.
      scale *= Math.max(0.3, Math.min(0.85, Math.sqrt(maxBytes / best.size) * 0.95));
    }
    throw new Error('I could not get under that size. Try a larger limit or JPG.');
  } finally { bmp.close(); canvas.width = canvas.height = 0; }
}
