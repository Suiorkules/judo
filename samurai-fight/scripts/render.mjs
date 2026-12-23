// node scripts/render.mjs preview | final | stills 0,17,120 [scale]
// STYLE=stickman renders the stickman version of the same fight.
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition, openBrowser } from '@remotion/renderer';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [mode = 'preview', list, scaleArg] = process.argv.slice(2);
// use a preinstalled headless Chrome if there is one; otherwise Remotion fetches its own
const local = process.env.BROWSER || '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell';
const browserExecutable = existsSync(local) ? local : null;
const chromiumOptions = { gl: process.env.GL || 'swangle' };
const common = { browserExecutable, chromiumOptions, timeoutInMilliseconds: 240000 };

const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.js'), publicDir: path.join(root, 'public') });
const sound = existsSync(path.join(root, 'public/fight.wav'));
const look = process.env.STYLE === 'stickman' ? 'stickman' : 'samurai';
const name = `${look}-fight`;
const inputProps = { sound, look };
const composition = await selectComposition({ serveUrl, id: look === 'stickman' ? 'StickmanFight' : 'SamuraiFight', inputProps, ...common });
mkdirSync(path.join(root, 'out/frames'), { recursive: true });

if (mode === 'stills') {
  const scale = Number(scaleArg || 0.5);
  const puppeteerInstance = await openBrowser('chrome', { browserExecutable, chromiumOptions, forceDeviceScaleFactor: scale });
  for (const f of list.split(',').map(Number)) {
    const t = Date.now();
    await renderStill({ serveUrl, composition, frame: f, scale, inputProps, puppeteerInstance, output: path.join(root, `out/frames/still-${String(f).padStart(3, '0')}.png`), ...common,
      onBrowserLog: (l) => l.type === 'error' && console.log('browser:', l.text) });
    console.log('frame', f, `${((Date.now() - t) / 1000).toFixed(1)}s`);
  }
  await puppeteerInstance.close({ silent: true });
} else {
  const final = mode === 'final';
  const started = Date.now();
  let last = 0;
  await renderMedia({
    serveUrl, composition, inputProps, ...common,
    codec: 'h264',
    outputLocation: path.join(root, final ? `out/${name}.mp4` : 'out/preview.mp4'),
    scale: final ? 1 : 1 / 3,
    crf: final ? 17 : 23,
    pixelFormat: 'yuv420p',
    imageFormat: final ? 'png' : 'jpeg',
    audioBitrate: '256k',
    enforceAudioTrack: sound,
    concurrency: Number(process.env.CONCURRENCY || 2),
    onProgress: ({ renderedFrames }) => {
      if (renderedFrames >= last + 25) { last = renderedFrames; console.log('rendered', renderedFrames, `${((Date.now() - started) / 1000).toFixed(0)}s`); }
    },
    onBrowserLog: (l) => l.type === 'error' && console.log('browser:', l.text),
  });
  // AAC pads the audio by a few milliseconds: trim the file to exactly 5.000 s
  if (final && sound) {
    const out = path.join(root, `out/${name}.mp4`);
    const tmp = path.join(root, 'out/frames/mux.mp4');
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-i', path.join(root, 'public/fight.wav'),
      '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-t', '5', '-movflags', '+faststart', tmp]);
    if (r.status === 0) renameSync(tmp, out);
  }
  console.log('done', `${((Date.now() - started) / 1000).toFixed(0)}s`);
}
