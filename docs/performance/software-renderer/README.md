# WSL software renderer optimisation

Measured on 15 October 2026 (Sydney), SDK base `c7d9693`, cache-reader base
`73803fd`. Both checkouts use branch `perf/software-renderer`.
Cache 2437 contains game revision 236.

The final candidate doubles throughput in the SDK sample's initial camera:
**7.6 → 16.7 FPS median (2.20×)**. These are actual render-frame counts over
three separate 10-second windows, not the instantaneous FPS overlay.

| Configuration | FPS samples | Median FPS | Draw calls/frame | Triangles/frame |
| --- | --- | ---: | ---: | ---: |
| Original, confirmation without profiler | 7.60, 7.29, 7.79 | 7.60 | 3,574 | 610,405 |
| Adjacent material batching | 9.99, 9.18, 8.39 | 9.18 | 35 | 610,405 |
| Batching + 8-tile spatial chunks | 14.99, 14.09, 15.88 | 14.99 | 86 | 193,065 |
| Batching + 4-tile spatial chunks, final | 14.69, 16.68, 17.08 | 16.68 | 183 | 177,547 |

The first measurement, with CPU profiling enabled, was 6.60, 6.99, 7.30 FPS.
The separate unprofiled confirmation above is the comparison used for the
2.20× claim. Raw JSON reports are in this directory.

## Environment and method

- WSL, AMD Ryzen 7 7800X3D; Chromium 151.0.7922.34, headless.
- ANGLE Vulkan SwiftShader (Subzero), explicitly selected with
  `--use-angle=swiftshader --enable-unsafe-swiftshader`.
- Browser viewport 1440×1024, device pixel ratio 1; actual game canvas
  1200×1024. Resolution, antialiasing and animation smoothing are unchanged.
- SDK development sample, fresh browser context, initial camera, 11 actors.
  The simulation remains running, including animations. Renderer FPS cap is
  disabled for measurement in both variants; the application default remains 60.
- Assets finish loading, then the page warms up for five seconds. No screenshot
  or CPU profile is taken during timed windows unless explicitly requested.
- Benchmark variants run sequentially. Software rendering varies with host load
  and camera composition; the result is specific to this scene and machine.

The benchmark instruments `render`, world `draw`, scene preparation and client
updates separately. Both render and world-draw throughput track the low FPS;
client cycles remain approximately 50 Hz. JavaScript render submission takes
about 1.1 ms in the final version; it is asynchronous and excludes rasterisation
and compositor waits. A short CPU profile was predominantly idle, suggesting
that optimising animation JavaScript alone would not address the main bottleneck.

## Changes and findings

`CacheRenderModel` previously added a geometry group for every triangle. A
textured player therefore incurred thousands of material draw calls. Adjacent
faces using the same material now share one group. Index and face order remain
intact, including alpha-blended faces and degenerate hidden faces; material
lookup follows the index buffer.

Static arenas previously used one region-sized mesh per material category.
Even when most scenery was outside the camera, the renderer submitted the full
region. Compiled scenes now use 4×4-tile spatial chunks, allowing Three.js frustum
culling to reject off-screen meshes. This reduces submitted triangles by 71%
in the measured view. All original scene triangles remain in the generated
bundle: Colosseum terrain 11,507, opaque 559,709, transparent 29,494.

An ordinary-depth-buffer experiment measured approximately 9.5–10.2 FPS after
batching, with no convincing improvement over batching alone. The original
logarithmic depth buffer was retained.

Asset regeneration uncovered compatibility gaps in the current cache-reader
checkout. The optimisation branch includes fixes already available on `beta`:
remove a duplicate `MusicTrackLoader` import, resolve sparse files by their real
IDs, and honour the `ModelGroup` option to preserve distinct coincident animated
vertices. These enable regeneration; they are not attributed any FPS gain.

## Reproduction

Use Node 20 and the standalone Playwright installation; no application dependency
or lockfile changes are needed. Start the sample with `npm run start`, then:

```bash
PLAYWRIGHT_MODULE=/home/supalosa/code/arena-visual-check/node_modules/playwright/index.mjs \
CHROMIUM_PATH=/home/supalosa/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome \
BENCH_OUTPUT=/tmp/software-renderer.json \
node scripts/bench/software-renderer.mjs
```

Regenerate assets after rebuilding the asset tool:

```bash
npm run build:assets-tool
npm run assets -- 2437
```

For the original baseline, preserve the original bundle before regeneration.
`BENCH_BUNDLE_DIR=/path/to/original/bundle BENCH_UNBATCHED=1` routes asset requests
to that bundle and expands material runs back into per-face draw calls. This was
used to confirm the original 3,574 calls and 610,405 triangles without reverting
source files. The preserved session bundle is `/tmp/software-renderer-baseline-bundle`.

Other options: `BENCH_SECONDS`, `BENCH_REPEATS`, `BENCH_URL`, `BENCH_SCREENSHOT`,
`BENCH_PROFILE` (CDP CPU profile), and `BENCH_VIEWS_DIR` (five camera screenshots
outside timed windows). `BENCH_REPEATS=0` performs captures without benchmarking.

## Validation

- SDK build passed on Node 20.
- Asset-tool tests passed, including scene partitioning, terrain coordinate and
  winding parity, and separate transparent meshes. Terrain tests now compare
  triangles independently of chunk traversal order.
- Cache-reader full suite passed: 18 tests, including sparse file lookups and
  independently animated coincident vertices.
- SDK suite: 230 passed, one existing failure in `SoundEffectSynth.test.ts`:
  the committed sound-pack fixture does not include every registered sound ID.
  The fixture, sound registry, synthesis code and that test are unchanged by this
  work; renderer grouping tests pass.
- Before/after camera screenshots inspected directly, without NInfer. Session
  screenshots are under `/tmp/software-original-views` and
  `/tmp/software-final-views`. Animated poses and counters may differ.
- Generated cache assets are ignored build output and must be regenerated or
  redeployed alongside the source change.
