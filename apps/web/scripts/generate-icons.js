#!/usr/bin/env node
// Generates PWA icons from public/icons/icon.png
// Requires: npm i -D sharp
import fs from 'fs';
import path from 'path';
import url from 'url';
import sharp from 'sharp';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');
const iconsDir = path.join(publicDir, 'icons');
const srcPng = path.join(iconsDir, 'icon.png');

if (!fs.existsSync(srcPng)) {
  console.error('Base icon not found at', srcPng);
  process.exit(1);
}

// Common PWA icon sizes
const sizes = [16, 32, 48, 72, 96, 128, 144, 152, 167, 180, 192, 256, 384, 512];

async function run() {
  await fs.promises.mkdir(iconsDir, { recursive: true });
  const img = sharp(srcPng).png({ compressionLevel: 9, progressive: true });

  await Promise.all(sizes.map(async (s) => {
    const out = path.join(iconsDir, `icon-${s}.png`);
    await img.resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toFile(out);
  }));

  // Apple touch icon standard
  await sharp(srcPng).resize(180, 180, { fit: 'contain', background: { r:0,g:0,b:0,alpha:0 } })
    .png({ compressionLevel: 9, progressive: true })
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));

  console.log('Icons generated at', iconsDir);
}

run().catch((e) => { console.error(e); process.exit(1); });
