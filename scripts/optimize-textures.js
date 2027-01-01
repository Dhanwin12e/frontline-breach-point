// Recompress source textures (keeps resolution, trims download size).
const sharp = require('sharp'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'public', 'assets', 'tex');
(async () => {
  for (const d of fs.readdirSync(root)) for (const f of fs.readdirSync(path.join(root, d))) {
    const p = path.join(root, d, f), src = fs.readFileSync(p);
    const out = await sharp(src).jpeg({ quality: f === 'normal.jpg' ? 88 : 80, mozjpeg: true }).toBuffer();
    if (out.length < src.length * 0.9) fs.writeFileSync(p, out);
  }
})();
