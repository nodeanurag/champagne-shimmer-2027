#!/usr/bin/env node
/**
 * Deterministic 60 Hz WebGL2 + GSAP film renderer following the Scribble pipeline contract:
 * - Serves dist/ on localhost and opens ?film=1 at 1280x960 in headless Chromium (CDP)
 * - Steps window.__FILM__.setFrame(n) for every frame n in [0..FRAMES-1]
 * - Pipes PNG frames directly into FFmpeg (libx264, bt709, yuv420p, CRF 16, +faststart)
 * - Supports --poses, --frames 0 60 120, --crf <n>, and --all (master + share + webp)
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const WIDTH = 1280;
const HEIGHT = 960;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function findBrowser() {
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);

  const localAppData = process.env.LOCALAPPDATA || '';
  const pwDir = path.join(localAppData, 'ms-playwright');
  if (fs.existsSync(pwDir)) {
    const entries = fs.readdirSync(pwDir).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const e of entries) {
      candidates.push(path.join(pwDir, e, 'chrome-win64', 'chrome.exe'));
      candidates.push(path.join(pwDir, e, 'chrome-win', 'chrome.exe'));
    }
  }

  candidates.push(
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  );

  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chromium/Chrome binary. Set CHROME_PATH env var.');
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safePath = path.normalize(urlPath).replace(/^(\.\.[\/\\])+/, '');
      let filePath = path.join(rootDir, safePath === '/' ? 'index.html' : safePath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/?film=1` });
    });
  });
}

function launchBrowser(browserPath, debugPort, userDataDir) {
  const args = [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader-webgl',
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    `--window-size=${WIDTH},${HEIGHT}`,
    'about:blank',
  ];
  return spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function waitForDevTools(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await fetchJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for Chromium DevTools endpoint.');
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }
  close() {
    this.ws.close();
  }
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let output = null;
  let crf = 16;
  let poses = false;
  let frames = null;
  let makeAll = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--poses') poses = true;
    else if (a === '--all') makeAll = true;
    else if (a === '--crf') crf = Number(args[++i]);
    else if (a === '--frames') {
      frames = [];
      while (i + 1 < args.length && /^\d+$/.test(args[i + 1])) {
        frames.push(Number(args[++i]));
      }
    } else if (!output) {
      output = a;
    }
  }
  if (!output) {
    throw new Error('Usage: node scripts/render_film.mjs <output.mp4|dir> [--poses|--frames ...] [--crf 16] [--all]');
  }
  return { output: path.resolve(output), crf, poses, frames, makeAll };
}

async function getFreePort() {
  return new Promise((resolve) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

async function main() {
  const opts = parseArgs(process.argv);
  const distDir = path.resolve('dist');
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html missing. Run `npm run build` first.');
  }

  const browserPath = findBrowser();
  const port = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-cdp-'));
  const { server, url } = await startStaticServer(distDir);
  const browser = launchBrowser(browserPath, port, userDataDir);
  let cdp = null;

  try {
    const wsUrl = await waitForDevTools(port);
    cdp = new CDP(wsUrl);
    await cdp.ready;

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url });

    // Wait for __FILM__.ready === true
    let meta = null;
    for (let i = 0; i < 80; i++) {
      meta = await cdp.eval(
        `window.__FILM__ && window.__FILM__.ready ? { frames: window.__FILM__.frames, fps: window.__FILM__.fps } : null`
      );
      if (meta) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    if (!meta) throw new Error('Timed out waiting for window.__FILM__.ready');
    await cdp.eval('document.fonts ? document.fonts.ready : Promise.resolve()');

    const { frames: totalFrames, fps } = meta;
    console.log(`Connected: ${WIDTH}x${HEIGHT} @ ${fps}fps, ${totalFrames} frames`);

    if (opts.poses || opts.frames) {
      fs.mkdirSync(opts.output, { recursive: true });
      const list = opts.frames || Array.from({ length: 6 }, (_, i) => Math.round((i * (totalFrames - 1)) / 5));
      for (const n of list) {
        await cdp.eval(`window.__FILM__.setFrame(${n})`);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const outFile = path.join(opts.output, `${String(n).padStart(5, '0')}.png`);
        fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));
        console.log(`Saved frame ${n} -> ${outFile}`);
      }
      return;
    }

    fs.mkdirSync(path.dirname(opts.output), { recursive: true });
    const ffArgs = [
      '-v', 'error',
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-framerate', String(fps),
      '-i', '-',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-c:v', 'libx264',
      '-crf', String(opts.crf),
      '-movflags', '+faststart',
      opts.output,
    ];

    const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
    const ffDone = new Promise((resolve, reject) => {
      ff.on('error', reject);
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    });

    const t0 = Date.now();
    for (let n = 0; n < totalFrames; n++) {
      await cdp.eval(`window.__FILM__.setFrame(${n})`);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(shot.data, 'base64');
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
      if ((n + 1) % 32 === 0 || n === totalFrames - 1) {
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`Rendered ${n + 1}/${totalFrames} frames (${elapsed}s)`);
      }
    }
    ff.stdin.end();
    await ffDone;
    console.log(`Wrote master MP4 -> ${opts.output}`);

    if (opts.makeAll) {
      const base = opts.output.replace(/\.mp4$/i, '');
      const sharePath = `${base}-share.mp4`;
      const webpPath = `${base}.webp`;

      console.log(`Encoding share copy -> ${sharePath}`);
      const r1 = spawnSync(
        'ffmpeg',
        [
          '-v', 'error', '-y', '-i', opts.output,
          '-c:v', 'libx264', '-crf', '23', '-preset', 'slow',
          '-pix_fmt', 'yuv420p',
          '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
          '-movflags', '+faststart',
          sharePath,
        ],
        { stdio: 'inherit' }
      );
      if (r1.status !== 0) throw new Error('Share encode failed');

      console.log(`Encoding looping WebP preview -> ${webpPath}`);
      const r2 = spawnSync(
        'ffmpeg',
        [
          '-v', 'error', '-y', '-i', opts.output,
          '-vf', 'fps=20,scale=640:480:flags=lanczos',
          '-loop', '0',
          '-c:v', 'libwebp', '-q:v', '78', '-preset', 'picture',
          webpPath,
        ],
        { stdio: 'inherit' }
      );
      if (r2.status !== 0) throw new Error('WebP encode failed');
    }
  } finally {
    if (cdp) cdp.close();
    browser.kill('SIGTERM');
    server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
