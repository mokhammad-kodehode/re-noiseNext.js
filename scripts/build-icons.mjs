#!/usr/bin/env node
/**
 * Renders the app icon set from one vector mark: a crescent moon with sound waves.
 *
 *   npm run icons:build
 *
 * Needs Playwright with Chromium (`npx playwright install chromium`); it is not a project
 * dependency because the PNGs are committed and this only runs when the mark changes.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'images');

const INK = '#07080F';
const AMBER = '#E9B872';

/**
 * The mark in a 1024 box, centred. `scale` shrinks it around the centre; Android's adaptive
 * foreground must keep everything inside the middle 66/108 of the canvas.
 */
function mark({ color, scale }) {
  const cx = 412;
  const cy = 512;
  const waves = [
    { r: 318, opacity: 1 },
    { r: 392, opacity: 0.62 },
    { r: 466, opacity: 0.3 },
  ];
  const span = (38 * Math.PI) / 180;
  const arcs = waves
    .map(({ r, opacity }) => {
      const x1 = cx + r * Math.cos(-span);
      const y1 = cy + r * Math.sin(-span);
      const x2 = cx + r * Math.cos(span);
      const y2 = cy + r * Math.sin(span);
      return `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${color}" stroke-opacity="${opacity}" stroke-width="40" stroke-linecap="round" fill="none"/>`;
    })
    .join('');
  // Visual bounds run from x≈172 to x≈882: shift so they sit in the middle.
  const shift = 512 - (172 + 882) / 2;
  return `
    <g transform="translate(512 512) scale(${scale}) translate(-512 -512) translate(${shift} 0)">
      <mask id="bite">
        <rect width="1024" height="1024" fill="white"/>
        <circle cx="${cx + 96}" cy="${cy - 78}" r="206" fill="black"/>
      </mask>
      <circle cx="${cx}" cy="${cy}" r="240" fill="${color}" mask="url(#bite)"/>
      ${arcs}
    </g>`;
}

function background({ rounded }) {
  return `
    <defs>
      <radialGradient id="glow" cx="0.3" cy="0.28" r="0.85">
        <stop offset="0" stop-color="#262B4D"/>
        <stop offset="0.55" stop-color="#11132A"/>
        <stop offset="1" stop-color="${INK}"/>
      </radialGradient>
    </defs>
    <rect width="1024" height="1024" rx="${rounded ? 224 : 0}" fill="url(#glow)"/>`;
}

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${body}</svg>`;

const TARGETS = [
  // iOS and the store listing: opaque, full bleed (the OS applies its own mask).
  {
    file: 'icon.png',
    size: 1024,
    body: background({ rounded: false }) + mark({ color: AMBER, scale: 0.78 }),
  },
  // Android adaptive icon: background colour comes from app.json.
  { file: 'android-icon-foreground.png', size: 1024, body: mark({ color: AMBER, scale: 0.54 }) },
  {
    file: 'android-icon-monochrome.png',
    size: 1024,
    body: mark({ color: '#FFFFFF', scale: 0.54 }),
  },
  // Splash: the mark alone on the splash background colour.
  { file: 'splash-icon.png', size: 512, body: mark({ color: AMBER, scale: 0.92 }) },
  {
    file: 'favicon.png',
    size: 64,
    body: background({ rounded: true }) + mark({ color: AMBER, scale: 0.86 }),
  },
];

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is required: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { file, size, body } of TARGETS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${svg(body).replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body></html>`,
    );
    await page.locator('svg').screenshot({ path: join(OUT, file), omitBackground: true });
    console.log(`${file.padEnd(30)} ${size}×${size}`);
  }
} finally {
  await browser.close();
}
