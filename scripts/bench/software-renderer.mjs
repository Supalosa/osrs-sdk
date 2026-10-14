// Dedicated throughput benchmark; does not use the screenshot/vision harness.
// PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node scripts/bench/software-renderer.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { cpus } from 'node:os';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/supalosa/code/arena-visual-check/node_modules/playwright/index.mjs');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/home/supalosa/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 }, deviceScaleFactor: 1 });
  if (process.env.BENCH_BUNDLE_DIR) {
    await page.route('**/cache-assets/*', async route => {
      const file = basename(new URL(route.request().url()).pathname);
      await route.fulfill({ body: await readFile(join(process.env.BENCH_BUNDLE_DIR, file)), contentType: file.endsWith('.json') ? 'application/json' : 'application/octet-stream' });
    });
  }
  page.on('pageerror', error => console.error(error));
  await page.goto(`${process.env.BENCH_URL || 'http://127.0.0.1:8000/'}?visual-harness=1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => window.__OSRS_VISUAL_HARNESS__?.viewport?.delegate?.knownActors.size > 0 && !document.querySelector('#trainer-loading'), null, { timeout: 180000 });
  await page.waitForTimeout(5000);
  if (process.env.BENCH_UNBATCHED === '1') {
    await page.evaluate(() => {
      window.__OSRS_VISUAL_HARNESS__.viewport.delegate.scene.traverse(object => {
        if (!object.isMesh || !Array.isArray(object.material)) return;
        object.geometry.groups = object.geometry.groups.flatMap(group =>
          Array.from({ length: group.count / 3 }, (_, i) => ({ start: group.start + i * 3, count: 3, materialIndex: group.materialIndex })));
      });
    });
  }
  const setup = await page.evaluate(() => {
    const { trainer, viewport } = window.__OSRS_VISUAL_HARNESS__;
    const view = viewport.delegate;
    trainer.setSettings({ renderFps: 0 });
    const gl = view.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    window.__bench = { render: [], draw: [], scene: [], client: [] };
    for (const [target, method, key] of [[view, 'render', 'render'], [viewport, 'draw', 'draw'], [view, 'draw3dScene', 'scene'], [view, 'clientTick', 'client']]) {
      const original = target[method];
      target[method] = function (...args) {
        const start = performance.now();
        const result = original.apply(this, args);
        window.__bench[key].push({ start, ms: performance.now() - start });
        return result;
      };
    }
    const meshes = [];
    view.scene.traverseVisible(object => {
      if (!object.isMesh) return;
      meshes.push({ triangles: (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3, groups: object.geometry.groups.length, materials: Array.isArray(object.material) ? object.material.length : 1, opacity: Array.isArray(object.material) ? null : object.material.opacity });
    });
    return { backend: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), canvas: { width: view.canvas.width, height: view.canvas.height }, settings: trainer.getSnapshot().settings, meshes: meshes.sort((a,b)=>b.triangles-a.triangles).slice(0,20) };
  });
  if (process.env.BENCH_EXPERIMENT) await page.evaluate(process.env.BENCH_EXPERIMENT);
  if (process.env.BENCH_SCREENSHOT) await page.screenshot({ path: process.env.BENCH_SCREENSHOT });
  if (process.env.BENCH_VIEWS_DIR) {
    await mkdir(process.env.BENCH_VIEWS_DIR, { recursive: true });
    const initial = await page.evaluate(() => {
      const view = window.__OSRS_VISUAL_HARNESS__.viewport.delegate;
      return { yaw: view.yaw.rotation.y, pitch: view.pitch.rotation.x };
    });
    for (const [name, yaw, pitch] of [
      ['north', initial.yaw, initial.pitch],
      ['east', initial.yaw + Math.PI / 2, initial.pitch],
      ['south', initial.yaw + Math.PI, initial.pitch],
      ['west', initial.yaw + Math.PI * 1.5, initial.pitch],
      ['high', initial.yaw, -1.2],
    ]) {
      await page.evaluate(({ yaw, pitch }) => {
        const view = window.__OSRS_VISUAL_HARNESS__.viewport.delegate;
        view.yaw.rotation.y = yaw;
        view.pitch.rotation.x = pitch;
      }, { yaw, pitch });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(process.env.BENCH_VIEWS_DIR, `${name}.png`) });
    }
    await page.evaluate(({ yaw, pitch }) => {
      const view = window.__OSRS_VISUAL_HARNESS__.viewport.delegate;
      view.yaw.rotation.y = yaw;
      view.pitch.rotation.x = pitch;
    }, initial);
    await page.waitForTimeout(1500);
  }
  const session = await page.context().newCDPSession(page);
  if (process.env.BENCH_PROFILE) { await session.send('Profiler.enable'); await session.send('Profiler.start'); }
  const samples = [];
  for (let i = 0; i < Number(process.env.BENCH_REPEATS || 3); i++) {
    await page.evaluate(() => { for (const key of Object.keys(window.__bench)) window.__bench[key] = []; window.__benchStart = performance.now(); });
    await page.waitForTimeout(Number(process.env.BENCH_SECONDS || 10) * 1000);
    samples.push(await page.evaluate(() => {
      const elapsed = performance.now() - window.__benchStart;
      const summary = {};
      for (const [key, entries] of Object.entries(window.__bench)) {
        const times = entries.map(e => e.ms).sort((a,b) => a-b);
        summary[key] = { count: entries.length, fps: entries.length * 1000 / elapsed, meanMs: times.reduce((a,b)=>a+b,0) / times.length, p50Ms: times[Math.floor(times.length/2)], p95Ms: times[Math.floor(times.length*.95)] };
      }
      const view = window.__OSRS_VISUAL_HARNESS__.viewport.delegate;
      return { elapsed, ...summary, renderer: { ...view.renderer.info.render }, actors: view.knownActors.size };
    }));
    console.log(JSON.stringify(samples.at(-1)));
  }
  if (process.env.BENCH_PROFILE) { const { profile } = await session.send('Profiler.stop'); await writeFile(process.env.BENCH_PROFILE, JSON.stringify(profile)); }
  const report = { engine: browser.version(), cpu: cpus()[0].model, bundleDir: process.env.BENCH_BUNDLE_DIR, unbatched: process.env.BENCH_UNBATCHED === '1', ...setup, samples };
  if (process.env.BENCH_OUTPUT) await writeFile(process.env.BENCH_OUTPUT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ backend: setup.backend, canvas: setup.canvas }));
} finally { await browser.close(); }
