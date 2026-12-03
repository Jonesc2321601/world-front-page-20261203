/**
 * Local proof for the entry, no dependencies: render twice, then check the bytes, the size,
 * the header, the picture's variety and the program's closedness. Run with `node test/run.js`.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
let failures = 0;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures += 1;
}

function render() {
  const dir = mkdtempSync(join(tmpdir(), 'world-page-'));
  const started = Date.now();
  const run = spawnSync(process.execPath, [join(root, 'main.ts')], {
    cwd: root,
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: dir },
    stdio: 'inherit',
    timeout: 60_000,
  });
  const ms = Date.now() - started;
  if (run.status !== 0) throw new Error(`main.ts exited ${run.status}`);
  return { dir, png: readFileSync(join(dir, 'entry.png')), ms };
}

const first = render();
const second = render();

/* 1. the program wrote the file the grader reads */
check('writes entry.png into the output directory', first.png.length > 0, `${first.png.length} bytes`);

/* 2. a real PNG: signature, then an IHDR we can read */
const signature = first.png.subarray(0, 8).toString('hex');
check('PNG signature', signature === '89504e470d0a1a0a', signature);

const ihdrAt = 8 + 4 + 4; // length, type, then the header body
const width = first.png.readUInt32BE(ihdrAt);
const height = first.png.readUInt32BE(ihdrAt + 4);
check('1024 x 1024 pixels', width === 1024 && height === 1024, `${width} x ${height}`);
check(
  '8-bit truecolour, no interlace',
  first.png[ihdrAt + 8] === 8 && first.png[ihdrAt + 9] === 2 && first.png[ihdrAt + 12] === 0,
  `depth ${first.png[ihdrAt + 8]}, type ${first.png[ihdrAt + 9]}, interlace ${first.png[ihdrAt + 12]}`,
);

/* 3. the gate's size cap */
const bytes = statSync(join(first.dir, 'entry.png')).size;
check('under the 1 MiB cap', bytes <= 1024 * 1024, `${Math.round(bytes / 1024)} KiB`);

/* 4. two runs, the same bytes */
const digest = (b) => createHash('sha256').update(b).digest('hex');
check('deterministic across runs', digest(first.png) === digest(second.png), digest(first.png).slice(0, 16));

/* 5. the page is drawn, not blank: decode it and count the colours */
function decode(png) {
  const parts = [];
  let at = 8;
  while (at < png.length) {
    const len = png.readUInt32BE(at);
    const type = png.subarray(at + 4, at + 8).toString('latin1');
    if (type === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  return inflateSync(Buffer.concat(parts));
}

const raw = decode(first.png);
check('decoded scanlines', raw.length === 1024 * (1 + 1024 * 3), `${raw.length}`);

const colours = new Set();
for (let y = 0; y < 1024; y += 7) {
  const row = y * (1 + 1024 * 3) + 1;
  for (let x = 0; x < 1024; x += 7) {
    const i = row + x * 3;
    colours.add((raw[i] << 16) | (raw[i + 1] << 8) | raw[i + 2]);
  }
}
check('at least four colours in use', colours.size >= 4, `${colours.size} sampled`);
check('ink and paper both present', colours.has(0xf3efe4) && colours.has(0x181410), `${colours.size}`);

/* 6. quick enough for a 60 s container */
check('renders in under 20 seconds', first.ms < 20_000, `${first.ms} ms`);

/* 7. the program reads no network and no clock */
const source = readFileSync(join(root, 'main.ts'), 'utf8');
const network = ['node:http', 'node:https', 'node:net', 'node:dns', 'fetch(', 'XMLHttpRequest'];
const found = network.filter((token) => source.includes(token));
check('no network in the program', found.length === 0, found.join(', ') || 'none');
check('no clock in the program', !source.includes('Date.now') && !source.includes('new Date'), 'none');

rmSync(first.dir, { recursive: true, force: true });
rmSync(second.dir, { recursive: true, force: true });

console.log(failures === 0 ? '\nall checks passed' : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);