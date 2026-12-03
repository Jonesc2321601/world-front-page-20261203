/**
 * THE WORLD, 3 December 2026 — one front page for one day.
 *
 * The program draws a 1024 x 1024 broadsheet in code: an 8x8 bitmap face designed here,
 * six hand-built geometric pictograms, and a PNG encoder written on top of node:zlib.
 * There is no network call, no clock read and no randomness, so two runs write the same bytes.
 *
 * Run outside the grader:  MAKEFUN_OUTPUT_DIR=out node main.ts
 */

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SIZE = 1024;
const PAPER: RGB = [243, 239, 228];
const PAPER_HI: RGB = [251, 248, 241];
const INK: RGB = [24, 20, 16];
const GRAY: RGB = [82, 74, 62];
const HAIR: RGB = [185, 175, 155];
const RED: RGB = [152, 26, 17];

type RGB = readonly [number, number, number];

class Sheet {
  readonly w: number;
  readonly h: number;
  readonly px: Uint8Array;

  constructor(w: number, h: number, fill: RGB) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i += 1) {
      this.px[i * 3] = fill[0];
      this.px[i * 3 + 1] = fill[1];
      this.px[i * 3 + 2] = fill[2];
    }
  }

  plot(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.px[i] = c[0];
    this.px[i + 1] = c[1];
    this.px[i + 2] = c[2];
  }

  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy += 1) {
      for (let xx = x0; xx < x1; xx += 1) this.plot(xx, yy, c);
    }
  }

  frame(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
    this.rect(x, y, w, t, c);
    this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c);
    this.rect(x + w - t, y, t, h, c);
  }

  /** A thick segment with square ends: a quad around the centre line. */
  bar(x0: number, y0: number, x1: number, y1: number, t: number, c: RGB): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (t / 2);
    const ny = (dx / len) * (t / 2);
    this.poly(
      [
        [x0 + nx, y0 + ny],
        [x1 + nx, y1 + ny],
        [x1 - nx, y1 - ny],
        [x0 - nx, y0 - ny],
      ],
      c,
    );
  }

  poly(pts: Array<[number, number]>, c: RGB): void {
    let top = Infinity;
    let bottom = -Infinity;
    for (const p of pts) {
      top = Math.min(top, p[1]);
      bottom = Math.max(bottom, p[1]);
    }
    const yStart = Math.max(0, Math.ceil(top - 0.5));
    const yEnd = Math.min(this.h - 1, Math.floor(bottom + 0.5));
    for (let y = yStart; y <= yEnd; y += 1) {
      const sy = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pts.length]!;
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) {
          xs.push(a[0] + ((sy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const xa = Math.max(0, Math.ceil(xs[i]! - 0.5));
        const xb = Math.min(this.w - 1, Math.floor(xs[i + 1]! + 0.5));
        for (let x = xa; x <= xb; x += 1) this.plot(x, y, c);
      }
    }
  }

  ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
    const outer = r + t / 2;
    const inner = r - t / 2;
    const y0 = Math.max(0, Math.floor(cy - outer));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + outer));
    const x0 = Math.max(0, Math.floor(cx - outer));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + outer));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d >= inner && d <= outer) this.plot(x, y, c);
      }
    }
  }

  disc(cx: number, cy: number, r: number, c: RGB): void {
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= r) this.plot(x, y, c);
      }
    }
  }

  arc(cx: number, cy: number, r: number, from: number, to: number, t: number, c: RGB): void {
    const steps = Math.max(16, Math.ceil(Math.abs(to - from) * r));
    let prev: [number, number] | null = null;
    for (let i = 0; i <= steps; i += 1) {
      const a = from + ((to - from) * i) / steps;
      const p: [number, number] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      if (prev) this.bar(prev[0], prev[1], p[0], p[1], t, c);
      prev = p;
    }
  }

  dashesY(x: number, y0: number, y1: number, dash: number, gap: number, t: number, c: RGB): void {
    for (let y = y0; y < y1; y += dash + gap) this.rect(x - t / 2, y, t, Math.min(dash, y1 - y), c);
  }

  dashesX(y: number, x0: number, x1: number, dash: number, gap: number, t: number, c: RGB): void {
    for (let x = x0; x < x1; x += dash + gap) this.rect(x, y - t / 2, Math.min(dash, x1 - x), t, c);
  }

  /** Halftone dots inside a polygon, the way a printed block shades a sky. */
  dots(pts: Array<[number, number]>, step: number, radius: number, c: RGB): void {
    let top = Infinity;
    let bottom = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (const p of pts) {
      top = Math.min(top, p[1]);
      bottom = Math.max(bottom, p[1]);
      left = Math.min(left, p[0]);
      right = Math.max(right, p[0]);
    }
    for (let y = Math.ceil(top); y <= bottom; y += step) {
      for (let x = Math.ceil(left); x <= right; x += step) {
        const px = x + (Math.floor(y / step) % 2 === 0 ? 0 : step / 2);
        if (inside(pts, px, y)) this.disc(px, y, radius, c);
      }
    }
  }
}

function inside(pts: Array<[number, number]>, x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/* ------------------------------------------------------------------ the face */

type Glyph = { w: number; rows: string[] };

const F: Record<string, Glyph> = {
  A: { w: 5, rows: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'] },
  B: { w: 5, rows: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'] },
  C: { w: 5, rows: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'] },
  D: { w: 5, rows: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'] },
  E: { w: 5, rows: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'] },
  F: { w: 5, rows: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'] },
  G: { w: 5, rows: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'] },
  H: { w: 5, rows: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'] },
  I: { w: 3, rows: ['111', '010', '010', '010', '010', '010', '111'] },
  J: { w: 5, rows: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'] },
  K: { w: 5, rows: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'] },
  L: { w: 5, rows: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'] },
  M: { w: 5, rows: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'] },
  N: { w: 5, rows: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'] },
  O: { w: 5, rows: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'] },
  P: { w: 5, rows: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'] },
  Q: { w: 5, rows: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'] },
  R: { w: 5, rows: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'] },
  S: { w: 5, rows: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'] },
  T: { w: 5, rows: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'] },
  U: { w: 5, rows: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'] },
  V: { w: 5, rows: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'] },
  W: { w: 5, rows: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'] },
  X: { w: 5, rows: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'] },
  Y: { w: 5, rows: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'] },
  Z: { w: 5, rows: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'] },
  '0': { w: 5, rows: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'] },
  '1': { w: 3, rows: ['010', '110', '010', '010', '010', '010', '111'] },
  '2': { w: 5, rows: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'] },
  '3': { w: 5, rows: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'] },
  '4': { w: 5, rows: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'] },
  '5': { w: 5, rows: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'] },
  '6': { w: 5, rows: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'] },
  '7': { w: 5, rows: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'] },
  '8': { w: 5, rows: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'] },
  '9': { w: 5, rows: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'] },
  ' ': { w: 3, rows: ['000', '000', '000', '000', '000', '000', '000'] },
  '.': { w: 2, rows: ['00', '00', '00', '00', '00', '00', '11'] },
  ',': { w: 2, rows: ['00', '00', '00', '00', '00', '01', '01', '10'] },
  ':': { w: 2, rows: ['00', '00', '11', '00', '00', '11', '00'] },
  ';': { w: 2, rows: ['00', '11', '00', '00', '11', '01', '10'] },
  "'": { w: 2, rows: ['10', '10', '00', '00', '00', '00', '00'] },
  '"': { w: 3, rows: ['101', '101', '000', '000', '000', '000', '000'] },
  '-': { w: 4, rows: ['0000', '0000', '0000', '1111', '0000', '0000', '0000'] },
  '/': { w: 5, rows: ['00001', '00010', '00010', '00100', '01000', '01000', '10000'] },
  '(': { w: 3, rows: ['001', '010', '100', '100', '100', '010', '001'] },
  ')': { w: 3, rows: ['100', '010', '001', '001', '001', '010', '100'] },
  '%': { w: 5, rows: ['11001', '11010', '00010', '00100', '01000', '01011', '10011'] },
  $: { w: 5, rows: ['00100', '01111', '10100', '01110', '00101', '11110', '00100'] },
  '?': { w: 5, rows: ['01110', '10001', '00001', '00010', '00100', '00000', '00100'] },
  '!': { w: 2, rows: ['11', '11', '11', '11', '11', '00', '11'] },
  '&': { w: 5, rows: ['01100', '10010', '10100', '01000', '10101', '10010', '01101'] },
  '+': { w: 5, rows: ['00000', '00100', '00100', '11111', '00100', '00100', '00000'] },
  '·': { w: 2, rows: ['00', '00', '00', '11', '00', '00', '00'] },
  '=': { w: 5, rows: ['00000', '00000', '11111', '00000', '11111', '00000', '00000'] },
};

function textWidth(text: string, scale: number, track = 0): number {
  const s = text.toUpperCase();
  let w = 0;
  for (let i = 0; i < s.length; i += 1) {
    const g = F[s[i]!];
    w += ((g ? g.w : 5) + 1 + track) * scale;
  }
  return w - (1 + track) * scale;
}

function drawText(sheet: Sheet, text: string, x: number, y: number, scale: number, color: RGB, track = 0): void {
  const s = text.toUpperCase();
  let pen = x;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i]!;
    const g = F[ch] ?? F['?']!;
    for (let ry = 0; ry < g.rows.length; ry += 1) {
      const row = g.rows[ry]!;
      for (let rx = 0; rx < row.length; rx += 1) {
        if (row[rx] === '1') sheet.rect(pen + rx * scale, y + ry * scale, scale, scale, color);
      }
    }
    pen += (g.w + 1 + track) * scale;
  }
}

function drawCentered(sheet: Sheet, text: string, cx: number, y: number, scale: number, color: RGB, track = 0): void {
  drawText(sheet, text, Math.round(cx - textWidth(text, scale, track) / 2), y, scale, color, track);
}

function wrap(text: string, scale: number, maxWidth: number, track = 0): string[] {
  const words = text.toUpperCase().split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, scale, track) <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/* ------------------------------------------------------------------ the page */

const M = 40; // page margin
const PAGE_W = SIZE - M * 2;
const COL_W = 301;
const COL_X = [M, M + 321, M + 642];
const ROW_Y = [292, 650];
const ROW_H = 336;
const PIC_W = 280;
const PIC_H = 86;

const sheet = new Sheet(SIZE, SIZE, PAPER);

function hairRule(y: number, x0 = M, x1 = SIZE - M): void {
  sheet.rect(x0, y, x1 - x0, 1, HAIR);
}

function inkRule(y: number, x0 = M, x1 = SIZE - M, t = 1): void {
  sheet.rect(x0, y, x1 - x0, t, INK);
}

/* masthead */
inkRule(40, M, SIZE - M, 3);
drawCentered(sheet, 'THE WORLD', SIZE / 2, 54, 12, INK, 1);
hairRule(148, M, SIZE - M);
inkRule(153, M, SIZE - M, 3);

/* the date, set as a black bar with a red tab */
const barY = 164;
const barH = 54;
sheet.rect(M, barY, PAGE_W, barH, INK);
sheet.rect(M, barY, 64, barH, RED);
drawCentered(sheet, '3', M + 32, barY + 10, 5, PAPER_HI, 0);
drawText(sheet, 'THURSDAY 3 DECEMBER 2026', M + 84, barY + 13, 4, PAPER_HI, 1);
drawText(sheet, 'MORNING EDITION', SIZE - M - 14 - textWidth('MORNING EDITION', 3, 1), barY + 17, 3, PAPER_HI, 1);

/* what else is inside, in two short lines */
const ticker = [
  'ALSO INSIDE  BOAT TOLL 100+ · BUFFETT DIES AT 96',
  'CHINA TESTS SPACE WEAPON · EBOLA VACCINE TRIAL',
];
let ty = barY + barH + 12;
for (const line of ticker) {
  drawCentered(sheet, line, SIZE / 2, ty, 3, GRAY, 0);
  ty += 24;
}
inkRule(ty + 8, M, SIZE - M, 1);

/* the two column rules */
for (let i = 0; i < 2; i += 1) {
  const gx = COL_X[i]! + COL_W + 10;
  sheet.rect(gx, ROW_Y[0]!, 1, ROW_Y[1]! + ROW_H - ROW_Y[0]!, HAIR);
}
hairRule(ROW_Y[0]! + ROW_H + 11);

type Story = {
  kicker: string;
  headline: string;
  deck: string;
  draw: (ox: number, oy: number) => void;
};

function cell(story: Story, col: number, row: number): void {
  const x = COL_X[col]!;
  const y = ROW_Y[row]!;

  sheet.rect(x, y + 6, 8, 8, RED);
  drawText(sheet, story.kicker, x + 15, y, 3, RED, 0);
  hairRule(y + 27, x, x + COL_W);

  const lines = wrap(story.headline, 5, COL_W, 0);
  for (let i = 0; i < lines.length && i < 4; i += 1) {
    drawText(sheet, lines[i]!, x, y + 34 + i * 38, 5, INK, 0);
  }

  hairRule(y + 186, x, x + COL_W);
  story.draw(x + (COL_W - PIC_W) / 2, y + 190);

  const deck = wrap(story.deck, 3, COL_W, 0).slice(0, 2);
  hairRule(y + 282, x, x + COL_W);
  for (let i = 0; i < deck.length; i += 1) {
    drawText(sheet, deck[i]!, x, y + 288 + i * 24, 3, GRAY, 0);
  }
}

/* ------------------------------------------------------------------ pictures */

/** Kyiv: a broken skyline, two streaks, smoke stacked in halftone. */
function picKyiv(ox: number, oy: number): void {
  const g = oy + 86;
  sheet.bar(ox, g, ox + PIC_W, g, 3, INK);
  // low blocks at the edges
  sheet.rect(ox + 4, oy + 54, 28, 32, INK);
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 2; c += 1) sheet.rect(ox + 9 + c * 11, oy + 60 + r * 9, 6, 5, PAPER);
  sheet.rect(ox + 236, oy + 66, 32, 20, INK);
  for (let c = 0; c < 3; c += 1) sheet.rect(ox + 241 + c * 9, oy + 71, 5, 6, PAPER);
  // slab tower
  sheet.rect(ox + 38, oy + 36, 22, 50, INK);
  for (let r = 0; r < 4; r += 1) sheet.rect(ox + 43, oy + 42 + r * 11, 12, 4, PAPER);
  // the broken tower
  sheet.poly(
    [
      [ox + 68, g],
      [ox + 68, oy + 40],
      [ox + 76, oy + 24],
      [ox + 84, oy + 38],
      [ox + 92, oy + 16],
      [ox + 100, oy + 34],
      [ox + 108, oy + 28],
      [ox + 108, g],
    ],
    INK,
  );
  for (let r = 0; r < 4; r += 1) sheet.rect(ox + 73, oy + 46 + r * 10, 30, 3, PAPER);
  // the domed church
  sheet.rect(ox + 116, oy + 60, 36, 26, INK);
  sheet.rect(ox + 126, oy + 48, 16, 12, INK);
  sheet.arc(ox + 134, oy + 48, 12, Math.PI, Math.PI * 2, 6, INK);
  sheet.bar(ox + 134, oy + 22, ox + 134, oy + 36, 2, INK);
  sheet.bar(ox + 128, oy + 27, ox + 140, oy + 27, 2, INK);
  sheet.rect(ox + 130, oy + 66, 8, 20, PAPER);
  // a pitched roof and a low wall
  sheet.poly([[ox + 158, g], [ox + 158, oy + 62], [ox + 172, oy + 50], [ox + 186, oy + 62], [ox + 186, g]], INK);
  sheet.rect(ox + 194, oy + 70, 34, 16, INK);
  // the streaks and their heads
  sheet.bar(ox + 262, oy + 2, ox + 206, oy + 32, 3, INK);
  sheet.poly([[ox + 196, oy + 36], [ox + 212, oy + 34], [ox + 206, oy + 24]], INK);
  sheet.bar(ox + 274, oy + 22, ox + 222, oy + 46, 3, INK);
  sheet.poly([[ox + 212, oy + 50], [ox + 228, oy + 48], [ox + 222, oy + 38]], INK);
  // smoke over the broken block
  sheet.dots(
    [
      [ox + 86, oy + 2],
      [ox + 116, oy + 2],
      [ox + 122, oy + 24],
      [ox + 98, oy + 26],
    ],
    5,
    1.4,
    INK,
  );
}

/** Hormuz: two coasts, a tanker in the channel, a dashed blockade, a missile. */
function picHormuz(ox: number, oy: number): void {
  const top: Array<[number, number]> = [
    [ox, oy],
    [ox + 116, oy],
    [ox + 92, oy + 18],
    [ox + 40, oy + 24],
    [ox, oy + 16],
  ];
  const bottom: Array<[number, number]> = [
    [ox + PIC_W, oy + PIC_H],
    [ox + 92, oy + PIC_H],
    [ox + 138, oy + 62],
    [ox + 206, oy + 56],
    [ox + PIC_W, oy + 74],
  ];
  sheet.poly(top, INK);
  sheet.poly(bottom, INK);
  sheet.dots(top, 6, 1, PAPER);
  sheet.dots(bottom, 6, 1, PAPER);
  // the tanker
  sheet.poly([
    [ox + 112, oy + 46],
    [ox + 172, oy + 46],
    [ox + 164, oy + 58],
    [ox + 120, oy + 58],
  ], INK);
  sheet.rect(ox + 126, oy + 34, 18, 12, INK);
  sheet.rect(ox + 131, oy + 26, 6, 8, INK);
  sheet.bar(ox + 152, oy + 28, ox + 152, oy + 46, 2, INK);
  for (let i = 0; i < 3; i += 1) sheet.rect(ox + 128 + i * 14, oy + 50, 8, 3, PAPER);
  // the blockade
  sheet.dashesY(ox + 196, oy + 14, oy + 80, 6, 5, 3, PAPER_HI);
  sheet.dashesY(ox + 196, oy + 14, oy + 80, 6, 5, 1, INK);
  sheet.bar(ox + 186, oy + 32, ox + 206, oy + 46, 2, INK);
  sheet.bar(ox + 206, oy + 32, ox + 186, oy + 46, 2, INK);
  // missiles from both coasts
  sheet.bar(ox + 24, oy + 14, ox + 106, oy + 40, 3, INK);
  sheet.poly([[ox + 116, oy + 44], [ox + 100, oy + 44], [ox + 106, oy + 34]], INK);
  sheet.bar(ox + 254, oy + 78, ox + 192, oy + 62, 3, INK);
  sheet.poly([[ox + 182, oy + 58], [ox + 196, oy + 54], [ox + 194, oy + 66]], INK);
}

/** Chips: a solid die, a guarded border opened at the middle, a crate beyond it. */
function picChips(ox: number, oy: number): void {
  const cx = ox + 36;
  const cy = oy + 44;
  sheet.rect(cx - 24, cy - 24, 48, 48, INK);
  sheet.frame(cx - 12, cy - 12, 24, 24, 3, PAPER);
  sheet.rect(cx - 5, cy - 5, 10, 10, INK);
  for (let i = 0; i < 4; i += 1) {
    const o = -14 + i * 9.5;
    sheet.rect(cx + o - 2, cy - 32, 4, 8, INK);
    sheet.rect(cx + o - 2, cy + 24, 4, 8, INK);
    sheet.rect(cx - 32, cy + o - 2, 8, 4, INK);
    sheet.rect(cx + 24, cy + o - 2, 8, 4, INK);
  }
  // the guarded border, open at the middle
  sheet.rect(ox + 102, oy + 2, 12, 32, INK);
  sheet.rect(ox + 102, oy + 54, 12, 30, INK);
  for (let r = 0; r < 4; r += 1) {
    sheet.rect(ox + 102, oy + 2 + r * 9, 12, 2, PAPER);
    sheet.rect(ox + 102, oy + 54 + r * 9, 12, 2, PAPER);
  }
  sheet.dashesY(ox + 108, oy, oy + PIC_H, 3, 3, 1, HAIR);
  // the die leaves through the gap
  sheet.bar(ox + 68, cy, ox + 166, cy, 5, INK);
  sheet.poly([[ox + 180, cy], [ox + 160, cy - 10], [ox + 160, cy + 10]], INK);
  // the crate it lands in
  sheet.frame(ox + 196, oy + 24, 68, 46, 4, INK);
  sheet.bar(ox + 196, oy + 70, ox + 264, oy + 24, 3, INK);
  sheet.bar(ox + 196, oy + 24, ox + 264, oy + 70, 3, INK);
  sheet.rect(ox + 196, oy + 44, 68, 5, INK);
}

/** Yields: a solid bar chart breaking through a dashed 5% ceiling. */
function picYields(ox: number, oy: number): void {
  const x0 = ox + 14;
  const base = oy + 82;
  const ceil = oy + 32;
  const heights = [10, 16, 22, 30, 36, 44, 58];
  const barAt = (i: number): number => x0 + 6 + i * 33;
  const lastBar = 6;
  for (let i = 0; i < heights.length; i += 1) {
    const h = heights[i]!;
    const top = base - h;
    const breaking = i === lastBar;
    sheet.rect(barAt(i), top, 22, h, breaking ? RED : INK);
    for (let k = 0; k < 3; k += 1) sheet.rect(barAt(i) + 5, top + 7 + k * 13, 12, 3, PAPER);
  }
  // the 5% ceiling: dashed, with a gap where the last bar has broken through it
  for (let x = x0 - 4; x < ox + 262; x += 12) {
    const insideGap = x > barAt(lastBar) - 8 && x < barAt(lastBar) + 30;
    if (!insideGap) sheet.rect(x, ceil - 1, 7, 2, INK);
  }
  // axis last, so it sits under the bars
  sheet.bar(x0 - 4, oy + 4, x0 - 4, base + 2, 3, INK);
  sheet.bar(x0 - 4, base + 2, ox + 268, base + 2, 3, INK);
  sheet.disc(barAt(lastBar) + 11, ceil - 10, 5, RED);
}

/** Climate: a hatched globe and a thermometer past its mark. */
function picClimate(ox: number, oy: number): void {
  const gx = ox + 64;
  const gy = oy + 44;
  sheet.ring(gx, gy, 36, 4, INK);
  sheet.arc(gx, gy, 36, 0.3, Math.PI - 0.3, 3, INK);
  sheet.arc(gx, gy, 36, Math.PI + 0.3, Math.PI * 2 - 0.3, 3, INK);
  sheet.dots(
    [
      [gx, gy],
      [gx + 38, gy + 38],
      [gx, gy + 38],
      [gx - 18, gy + 38],
    ],
    4,
    1.6,
    GRAY,
  );
  // heat rising off the globe
  for (let i = 0; i < 3; i += 1) {
    let px = ox + 110;
    let py = oy + 22 + i * 22;
    for (let k = 0; k < 4; k += 1) {
      const nx = px + 8;
      const ny = py + (k % 2 === 0 ? -6 : 6);
      sheet.bar(px, py, nx, ny, 4, INK);
      px = nx;
      py = ny;
    }
  }
  // the thermometer
  const tx = ox + 214;
  sheet.frame(tx - 9, oy + 2, 18, 58, 4, INK);
  sheet.rect(tx - 4, oy + 24, 8, 38, RED);
  sheet.disc(tx, oy + 70, 14, RED);
  sheet.ring(tx, oy + 70, 14, 4, INK);
  for (let i = 0; i < 5; i += 1) sheet.rect(tx - 18, oy + 10 + i * 9, 7, 2, INK);
  sheet.bar(tx, oy + 24, tx + 13, oy + 24, 2, RED);
  sheet.bar(tx + 34, oy + 52, tx + 34, oy + 20, 4, INK);
  sheet.poly([[tx + 34, oy + 8], [tx + 25, oy + 24], [tx + 43, oy + 24]], INK);
}

/** Israel: the Knesset colonnade and a ballot going into the box. */
function picIsrael(ox: number, oy: number): void {
  const base = oy + 84;
  sheet.rect(ox + 4, oy + 44, 154, 8, INK);
  sheet.rect(ox + 6, oy + 52, 150, 30, INK);
  for (let i = 0; i < 7; i += 1) sheet.rect(ox + 16 + i * 21, oy + 56, 7, 26, PAPER);
  for (let i = 0; i < 3; i += 1) sheet.rect(ox + 50, base - 2 - i * 4, 66, 3, INK);
  sheet.bar(ox + 158, oy + 14, ox + 158, oy + 44, 2, INK);
  sheet.poly([[ox + 159, oy + 14], [ox + 188, oy + 20], [ox + 159, oy + 28]], INK);
  // the ballot box
  sheet.frame(ox + 196, oy + 42, 64, 40, 4, INK);
  sheet.rect(ox + 205, oy + 50, 44, 3, INK);
  sheet.rect(ox + 205, oy + 48, 44, 2, PAPER);
  // the slip above it, with its cross
  sheet.frame(ox + 212, oy + 6, 30, 30, 3, INK);
  sheet.bar(ox + 217, oy + 20, ox + 224, oy + 27, 3, INK);
  sheet.bar(ox + 224, oy + 27, ox + 236, oy + 12, 3, INK);
  sheet.bar(ox + 227, oy + 36, ox + 227, oy + 44, 3, INK);
  sheet.poly([[ox + 227, oy + 50], [ox + 221, oy + 42], [ox + 233, oy + 42]], INK);
}

const stories: Story[] = [
  {
    kicker: 'EUROPE · WAR',
    headline: 'RUSSIAN STRIKES BATTER KYIV',
    deck: '25 KILLED, EMBASSY HIT',
    draw: picKyiv,
  },
  {
    kicker: 'MIDEAST · ENERGY',
    headline: 'IRAN VOWS TO HIT OIL HUBS',
    deck: 'BLOCKADE BITES, OIL SLIPS',
    draw: picHormuz,
  },
  {
    kicker: 'ASIA · CHIPS',
    headline: 'NVIDIA CHIPS REACHED CHINA',
    deck: 'CONGRESS QUIZZES CHIEF',
    draw: picChips,
  },
  {
    kicker: 'US · MARKETS',
    headline: 'US 10-YEAR YIELD STAYS ABOVE 5%',
    deck: 'TRADERS AWAIT JOBS DATA',
    draw: picYields,
  },
  {
    kicker: 'CLIMATE',
    headline: 'WORLD PASSES 2C WARMING MARK',
    deck: 'NEARLY TWO WEEKS, NO PRECEDENT',
    draw: picClimate,
  },
  {
    kicker: 'ISRAEL · VOTE',
    headline: 'EISENKOT SET TO TAKE POWER',
    deck: 'DEALS STRUCK, VOTE IN DAYS',
    draw: picIsrael,
  },
];

let index = 0;
for (let row = 0; row < 2; row += 1) {
  for (let col = 0; col < 3; col += 1) {
    cell(stories[index]!, col, row);
    index += 1;
  }
}

/* the sheet is a front page, not a poster: no footer line, just the six blocks */

/* ------------------------------------------------------------------ the file */

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePng(s: Sheet): Uint8Array {
  const raw = new Uint8Array(s.h * (1 + s.w * 3));
  for (let y = 0; y < s.h; y += 1) {
    const at = y * (1 + s.w * 3);
    raw[at] = 0;
    raw.set(s.px.subarray(y * s.w * 3, (y + 1) * s.w * 3), at + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, s.w);
  dv.setUint32(4, s.h);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ];
  let total = 0;
  for (const p of parts) total += p.length;
  const png = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    png.set(p, at);
    at += p.length;
  }
  return png;
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
const png = encodePng(sheet);
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`entry.png ${SIZE}x${SIZE} ${png.length} bytes`);