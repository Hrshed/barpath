# Barpath

A personal, local-first barbell velocity PWA. Built for a **base iPhone 17**, Safari, a stationary phone during the set, and controlled squat/bench/deadlift movements.

**[Open the iPhone app](https://hrshed.github.io/barpath/)** · [Source repository](https://github.com/Hrshed/barpath)

The full prototype is implemented. **Physical iPhone accuracy and sustained frame rate have not been validated here.** The first hardware milestone is the calibration protocol below; a stable scan is a consistency check, not proof of absolute accuracy.

## Run on your computer

Use Node 22.12+ (Node 24 recommended) and Python 3 for vendor verification.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. **Explore a sample** shows explicitly synthetic results without a camera. **Calibration lab → Check vision engines** loads the real OpenCV and WASM VIO workers without requesting sensors.

```sh
npm run build
npm run preview
```

`dist/` is the deployable static application. Vision binaries and icons are already included; normal installation does not require Rust, model downloads, Python packages, an API key, or an AI service.

## Open on your iPhone

Camera and motion access require a secure origin. `http://your-computer-IP:5173` is **not** sufficient for iPhone sensors.

Open **https://hrshed.github.io/barpath/** in Safari, then choose **Share → Add to Home Screen**. All camera capture, IMU handling, vision, velocity calculation, and session storage run on the iPhone. GitHub Pages only serves static files; the PC is not needed.

Pushes to `main` run `.github/workflows/pages.yml`: install dependencies, verify the pinned VIO assets, test, build under the repository subdirectory, and publish through GitHub Pages. For a fork, enable **Settings → Pages → Source: GitHub Actions**. The workflow derives `BASE_PATH` from the repository name.

Pages cannot supply the `_headers` file's custom headers. A single Workbox service worker provides both offline caching and isolation headers. On the first visit the app may reload once, while idle, after its cache is ready; this enables WASM threads where the browser supports isolation. It never initiates that reload during capture or results review, and falls back to single-threaded VIO when needed. Other static hosts can use `dist/` directly; set `BASE_PATH=/your-subdirectory/` at build time if required. The default local build uses `/`.

For a temporary development URL, if `cloudflared` is installed:

```sh
npm run dev
# In another terminal:
cloudflared tunnel --url http://localhost:5173
```

The tunnel makes that development server reachable through its generated URL. Close it when finished. For offline installation, use the **production build**, not the Vite development server.

In Safari choose **Share → Add to Home Screen**. Leave the app online until **READY OFFLINE** appears in the footer. The first cache is about 19 MB uncompressed, including third-party notices. Later operation stays on-device; the app makes no analytics, image-upload, model API, or account requests. Browser storage can still be evicted; export sessions you want to keep.

## Measure a set

1. Keep the phone upright in portrait, supported and mostly facing the plate face. The full travel must fit in frame. Prefer lettering/textured plates and bright, steady light.
2. The default camera preset is **iPhone 17, 26 mm-equivalent main lens**. In **Setup & device details**, choose another preset if needed. Safari does not expose an exact iPhone model; screen dimensions cannot distinguish the base 17 from every Pro. Apple's [base iPhone 17 specs](https://www.apple.com/iphone-17/specs/) specify 26 mm, whereas the upstream shared family preset uses 24 mm.
3. Tap **Start camera** and allow camera and Motion & Orientation Access. No microphone access is requested. The app prefers the physical main rear camera over a virtual multi-camera device where its label is recognizable.
4. Tap 6–12 vertices **in order** around the visible plate face. Close the outline, then tap the sleeve centre. This marks the rotation centre, not the mask centroid.
5. With the bar and plate stationary, hold still briefly, then move the phone sideways around half a metre with gentle changes of view. Include textured stationary background. Rotation alone cannot establish metric scale.
6. Once geometry stabilizes, place the phone on its support without losing the plate. Wait at least a second and tap **Finish scan**. The app also checks recent camera-pose motion.
7. Choose the lift and tap **Start set**. Positive velocity is upward. Tap **Stop set**, then review/export the curve and rep table.

Camera motion, poor tracking, hiding/locking the app, or changing orientation interrupts capture and requires a fresh scan. A partial set is saved with an interruption reason and an invalid sample. Never silently reuse calibration after repositioning the phone.

The measurement is **2D motion within the plate plane**. Movement toward/away from the camera, changing bar tilt, plate wobble, focus/stabilization changes, and occlusion can invalidate the model. A stationary phone's IMU detects phone movement; it is not a sensor attached to the bar.

## First hardware milestone

Do this before using the outputs for training decisions:

1. Scan three plate sizes, including nonstandard plates, three times each. In **Calibration lab**, compare reconstructed horizontal face width with a tape/ruler measurement. The reference is logged independently and never fed back into scale estimation. Target **≤5% scale error**. Repeated scans of one plate should agree.
2. Verify rejection with an unmoving phone, pure phone rotation, poor texture, lost plate tracking, and VIO resets. A tracking status on its own must not enable **Finish scan**.
3. Film a known vertical travel and independently identify the ascent's start/end. Compare mean concentric velocity to displacement / elapsed time. Target error within the larger of **10% or 0.05 m/s** across squat, bench, and deadlift. An encoder is a better reference if available. This does not validate per-frame accuracy.
4. Confirm **≥30 processed fps** and **≤200 ms estimated display delay** over repeated sets on the actual phone, both in Safari and installed mode. The delay includes the causal filter but is not a hardware-timestamp latency measurement on browsers that omit capture timestamps.
5. Test airplane-mode reopening, screen locking, camera bumps, permission denial, and CSV export.

If automatic sizing fails these checks, stop at the recorded evidence. Do not assume a standard diameter, fall back to learned monocular depth, or begin writing a new VIO system to hide the failure.

## How it works

- **Capture:** `requestVideoFrameCallback`, actual media timestamps for velocity, and the upstream clock convention plus an estimated camera/IMU offset for VIO. Camera frames are converted to grayscale and transferred to workers. At most two VIO frames and one optical-flow frame are in flight; older captures are skipped instead of accumulating lag.
- **Scale scan:** pinned visloc-rs WASM VIO, WebGPU frontend where available, WASM CPU fallback, and optional WASM threads. Project 3D landmarks into the tracked plate outline, exclude the sleeve area, fit a plane with RANSAC/SVD, and require spatial support, baseline, low residual, and stable reconstructed dimensions. Its own still-start, watchdog, and online time sync are reused.
- **Lift:** stop VIO, use OpenCV pyramidal Lucas–Kanade forward/backward tracking, transform correspondences to the metric plane, and fit a unit-scale rigid transform. Transform the marked hub to separate rotation from translation. Background features and IMU changes detect camera movement.
- **Velocity:** a causal trailing 100 ms least-squares slope, using elapsed frame timestamps. Gaps over 150 ms reset the filter. Invalid intervals are preserved in CSV/chart data. Rep detection requires upward motion and at least 10 cm travel, and waits through pauses shorter than one second.
- **Persistence:** IndexedDB via idb, CSV and complete session JSON export. The sample set is synthetic and is never inserted into camera history. Raw camera frames are not saved.
- **PWA:** prompt-based updates, offered outside capture. Same-origin assets are precached, including both VIO builds and the OpenCV worker. No inference backend or Foundation Models API is used.

Key contracts are in `src/types.ts`: plate selection, metric calibration (intrinsics/pose/plane/capture settings), timestamped samples with validity, and sessions. A future YOLO mask provider can supply a `PlateSelection`; training/model inference is intentionally deferred. Keep the sleeve centre explicit even when a model supplies the outline.

## Checks

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:pages
npm run vendor:verify
```

Unit tests cover geometry, arbitrary plate sizes, outliers, pure rotation, irregular timing, invalid intervals, pauses, and calibration rejection. Browser tests exercise the production build, actual vision assets, offline cache, session persistence/export, and mobile layout. Browser automation is not a substitute for a physical iPhone test.

`npm run test:pages` builds under `/barpath/` and runs the browser suite against a Pages-like server that sends **no isolation headers**. It verifies the service-worker bootstrap, subdirectory assets, real vision workers, and offline reopening. It leaves `dist/` built for that subdirectory; run `npm run build` afterward for a root-path local preview.

`npm run icons` regenerates the PNG install icons from the repository SVG.

The upstream assets are checked into `public/vendor/vio`. `manifest.json` records source URLs, reference source revision, and **independent SHA-256 pins for each browser distribution asset**. `npm run vendor:download` restores assets only if their checksums agree; upstream changes require an explicit `python3 scripts/vendor.py --update` and renewed testing. Source adaptation and distribution hashes are recorded separately; this project does not claim reproducible upstream builds. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License and credit

Original Barpath code and assets are **source available under [PolyForm Noncommercial 1.0.0](LICENSE)**. Noncommercial use and modification are permitted under its terms. This is not an unrestricted open-source license. Preserve the [Required Notice](NOTICE), including credit to **Hrshed and the Barpath contributors** and the original repository URL, when distributing copies. The license also defines permitted personal uses and use by qualifying noncommercial organizations; see the full text for its precise terms.

Third-party components retain their own licenses, including their existing commercial-use permissions. Our license does not replace those licenses. The build includes `license.txt`, `NOTICE.txt`, and full runtime dependency texts in `third-party-licenses.txt`; the app footer links to the project attribution and license. `npm run build` generates these files automatically.
