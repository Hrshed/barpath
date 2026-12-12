# Barpath

A personal, offline workout planner and training journal with a barbell velocity tool. Built for a **base iPhone 17** and Safari. All planning, logging, video storage, camera processing, and motion sensing run on the phone.

**[Open the iPhone app](https://hrshed.github.io/barpath/)** · [Source repository](https://github.com/Hrshed/barpath)

The companion supports multiweek plans, set logging, optional videos, history, graphs, and an explicit tested-1RM ledger. **Physical iPhone velocity accuracy and sustained frame rate have not been validated here.** The first hardware milestone is the calibration protocol below; a stable scan is a consistency check, not proof of absolute accuracy.

## Languages and calendar continuity

The interface supports German, Turkish, English and Simplified Chinese, offline. The primary device/browser language is used by default; unsupported primary languages fall back to English. Settings provides a persistent language override or Device default. Dates and weekdays use the chosen locale; stored IDs, numeric prescriptions, unit values and user-authored program text are not rewritten.

Session groups and session emphasis are independent optional fields. The app no longer guesses a split from words in titles. Without explicit groups, Today shows weekly session completion. `trainingStyle` records the source's stated structure; `focus` is an explicitly defined session group and `emphasis` is a session priority. `rule.md` covers multiple structures without prescribing any one split.

The month calendar joins completed logged training with a darker green chain, bridging rest days in a lighter shade only within the program's rolling seven-day rest allowance. No empty or active workout counts as completed training, and future sessions are never fabricated. A gap over the allowance breaks the chain.

## Flexible training hub

Today shows only your current training week as a two-column grid. Push/Pull/Legs and other focuses have session quotas; variants stay separate (Push A, Push B). Follow the next suggested card or choose any unfinished session. Pick your current week with the program selector. Rest balance shows extra/fewer rest days against the suggested sequence without rescheduling workouts. The month calendar records completed training and lets you choose a training date. Existing program files remain supported; explicit `focus`, weekly `quota`, and `restDays` are optional additions to schema version 1.

During training, warm-ups share one banner; working sets stay grouped by exercise or superset. Sections stay open until you close them. A green fill progresses down each group, with the next set marked at the left. Load, reps, and RPE share a single row with the tick. Prescribed values appear as muted defaults or hints inside those fields; an untouched RPE hint is never logged as your actual RPE. Rest lines open a duration editor before a set, and offer −15/+15 seconds, direct remaining-time editing, and skip during a countdown. Sound lives in the rest editor. The bottom navigation includes Velocity and remains available in the velocity lab; leaving an active lab capture saves an interrupted take. The workout camera offers Velocity and Video-only modes together.

## Exercise library and quick sessions

The reference-style workout table shows previous completed performance, load, reps, completion, and matching Record/Velocity controls. Add sets within an exercise, add exercises from the searchable offline library, or start an unplanned Quick workout. Ad-hoc additions affect this workout snapshot, not its saved program or weekly quotas. Each set retains RPE and notes in its options. The fourth 1RM shortcut is the overhead press; its velocity capture is not supported by the current estimator.

Progress combines Graphs, a dedicated 1RM segment, and workout History. The 1RM segment has four lift shortcuts, an extra-exercise picker, optional testing guidance, direct test entry, and separate failed-test history. Saved tested 1RM and calculated workout e1RM remain separate.

The offline library derives from 880 public-domain free-exercise-db entries plus Barpath's canonical lifts and user exercises, with canonical duplicate movements filtered. Equipment and muscle filters work offline. This is an independent library, not an exact copy of Strength Level's catalog. Strength Level's exercise data, numerical standards and ranking models require permission even for noncommercial apps; Barpath links out to their standards instead. No performance category or percentile is invented locally. Source revision and license are retained in the third-party notices.

## Plan and track training

1. **Plans → New program:** set units, weeks, relative days, exercise order, straight sets or supersets, reps (fixed, ranges, AMRAP), target RPE, loads, rest seconds, and notes. Add custom movement variants with distinct stable IDs. Missing or empty days are rest days. Duplicate weeks and sets to avoid retyping.
2. **Progress → Tested 1RM history:** optionally enter a successful tested single with its date for each movement. Percentages resolve from the **most recent successful explicit test**, even when it is lower than an older result. Failed tests never become a baseline. Calculated workout e1RM never supplies percentage targets. Missing tests leave the target unresolved for manual entry.
3. **Activate** a plan and choose the date for week 1, day 1 (not necessarily Monday). Today shows the current week’s ordered training cards and focus quotas. Start any unfinished session, take rest whenever needed, or choose your current week. The month calendar records your training dates. Starting snapshots the prescriptions, resolved loads, and their source test IDs, so subsequent plan or 1RM changes do not alter that workout.
4. Enter actual total external load and reps, optionally your RPE, then tap **✓**. Fixed reps and resolved loads are prefilled; reported RPE starts blank. Set fields and ticks save immediately to IndexedDB. There is one active workout, which resumes after reopening. Supersets alternate sets and start rest after the full round. The rest timer stores a wall-clock deadline; it catches up after suspension. Sound works best in the foreground.
5. **Measure velocity / record video** opens a separate capture screen. Standard squat/bench/deadlift support the existing estimator; other movements support native video only. Choose metrics only or video with metrics before a camera set, optionally remembering the choice. Video is off by default unless chosen. Encoding uses the camera's existing stream with no microphone. Set capture can save a take alone or also tick the set. Multiple takes are retained; select which supplies velocity metrics. Calibration can be reused for the next set only while that camera remains open, fixed, and valid.
6. **Finish workout → Save & finish** keeps completed sets, marks the rest skipped, and adds only explicitly confirmed tested singles to the test ledger. A failed confirmed test is retained as failed. **Cancel workout** asks for confirmation, then deletes only that draft and its captures/videos. Previous history, plans, and tested 1RMs remain.
7. **History:** review sets, curves, and optional saved video; download metrics as JSON/CSV and videos as MP4 or WebM according to browser support. Delete video without deleting metrics. **Progress:** graph volume, load, reps, sets, RPE, calculated/tested 1RM, velocity, velocity loss, and duration. Graphs exclude drafts and warm-ups by default.

RPE is rating of perceived exertion; it differs from RIR (reps in reserve). The initial velocity estimate is explicitly **low confidence and unvalidated**: for at least two detected reps in an uninterrupted calibrated capture with ≥90% valid samples, let `loss = clamp(1 - last_mean_velocity / fastest_mean_velocity, 0, 1)`. Estimate `clamp(6 + 8 × loss, 6, 10)`, rounded to 0.5; zero loss displays ≤6. Method `velocity-loss-v1`, version, inputs, confidence, actual load/reps, and user-reported RPE are stored independently for future analysis. This heuristic does not claim an exact RPE or personalize itself from a few sets.

Volume is logged external load × reps. No body mass is guessed for bodyweight movements. Epley calculated e1RM is available for weighted sets of 1–10 reps; singles equal their logged load. It remains separate from tested 1RM. Workout duration is elapsed time, including breaks.

### Import an existing program

Give the source program and **[rule.md](rule.md)** to an LLM or convert it manually. Validate against **[program.schema.json](program.schema.json)** and compare **[program.example.json](program.example.json)**. Import through Plans, review the preview, then save a new copy and activate it. Imports cannot replace workouts, settings, or 1RM history. Unsupported source instructions belong in review notes, not invented prescriptions.

`src/workout/schema.ts` is the single source for program structure and runtime semantic validation. `npm run program:generate` regenerates the schema/example at the repository root and in `public/`, and copies `rule.md` into the offline app. Normal builds run it automatically. JSON Schema describes structural constraints; runtime checks also validate cross-references, uniqueness, block cardinality, and min/max ordering.

### Storage and recovery

IndexedDB upgrades the original v1 `barpath` database in place to v2, preserving standalone velocity sessions and calibration validations. New stores hold plans, exercise identity, tested attempts, active/finished workouts, preferences, recording metadata, and one-second video chunks. Older tabs release their connection during upgrade. App updates and the initial isolation reload wait until there is no active workout or capture.

Recording chunks are written during capture. An abrupt browser termination retains available chunks and marks unfinished recordings interrupted on reopening; a partially written MP4 may not be playable. Save normally before locking the phone. A storage or encoding failure leaves set metrics available, and cancellation prevents delayed encoder writes from recreating discarded data. Settings exposes browser storage usage, a persistent-storage request, video deletion/download, and an export of all metrics and plans. That export contains video metadata only; download video files separately. There is no cloud synchronization or backup restore flow. Clearing Safari website data or browser eviction can remove local data, so keep exports of important training history and videos.

## Run on your computer

Use Node 22.12+ (Node 24 recommended) and Python 3 for vendor verification.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. **Today → Velocity tool → Explore a sample** shows explicitly synthetic results without a camera. The tool's **Calibration lab → Check vision engines** loads the real OpenCV and WASM VIO workers without requesting sensors.

```sh
npm run build
npm run preview
```

`dist/` is the deployable static application. Vision binaries and icons are already included; normal installation does not require Rust, model downloads, Python packages, an API key, or an AI service.

## Open on your iPhone

Camera and motion access require a secure origin. `http://your-computer-IP:5173` is **not** sufficient for iPhone sensors.

Open **https://hrshed.github.io/barpath/** in Safari, then choose **Share → Add to Home Screen**. All camera capture, IMU handling, vision, velocity calculation, and session storage run on the iPhone. GitHub Pages only serves static files; the PC is not needed.

Pushes to `main` run `.github/workflows/pages.yml`: install dependencies, verify the pinned VIO assets, test, build under the repository subdirectory, and publish through GitHub Pages. For a fork, enable **Settings → Pages → Source: GitHub Actions**. The workflow derives `BASE_PATH` from the repository name.

Pages cannot supply the `_headers` file's custom headers. A single Workbox service worker provides both offline caching and isolation headers. On the first visit the app may reload once, while idle, after its cache is ready; this enables WASM threads where the browser supports isolation. It defers this reload and offered updates during an active workout or camera capture, and falls back to single-threaded VIO when needed. Hash routes work under the Pages repository subdirectory. Other static hosts can use `dist/` directly; set `BASE_PATH=/your-subdirectory/` at build time if required. The default local build uses `/`.

For a temporary development URL, if `cloudflared` is installed:

```sh
npm run dev
# In another terminal:
cloudflared tunnel --url http://localhost:5173
```

The tunnel makes that development server reachable through its generated URL. Close it when finished. For offline installation, use the **production build**, not the Vite development server.

In Safari choose **Share → Add to Home Screen**. Leave the app online until **Ready offline** appears at the top of the companion (or in the velocity tool's footer). The first cache is about 19 MB uncompressed, including third-party notices. Later operation stays on-device; the app makes no analytics, image-upload, model API, or account requests. Browser storage can still be evicted; export sessions you want to keep.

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
- **Persistence:** IndexedDB via idb, CSV and session JSON export. Workout video uses native MediaRecorder with MP4 preferred and WebM fallback, only when requested. The standalone velocity lab still saves metrics only. The sample set is synthetic and is never inserted into camera history.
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

Unit tests cover geometry, arbitrary plate sizes, timing, calibration rejection, program validation, tested-1RM selection and snapshots, RPE inputs, supersets, dates across DST, v1 data migration, partial/idempotent Finish, cancellation cascades and delayed video writes. Browser tests exercise the production build, planner/imports, actual encoded video playback after reload, storage deletion, draft resume, graph data, real vision assets, offline cache, and mobile layout. Browser automation is not a substitute for a physical iPhone test.

`npm run test:pages` builds under `/barpath/` and runs the browser suite against a Pages-like server that sends **no isolation headers**. It verifies the service-worker bootstrap, subdirectory assets, real vision workers, and offline reopening. It leaves `dist/` built for that subdirectory; run `npm run build` afterward for a root-path local preview.

`npm run icons` regenerates the PNG install icons from the repository SVG.

The upstream assets are checked into `public/vendor/vio`. `manifest.json` records source URLs, reference source revision, and **independent SHA-256 pins for each browser distribution asset**. `npm run vendor:download` restores assets only if their checksums agree; upstream changes require an explicit `python3 scripts/vendor.py --update` and renewed testing. Source adaptation and distribution hashes are recorded separately; this project does not claim reproducible upstream builds. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License and credit

Original Barpath code and assets are **source available under [PolyForm Noncommercial 1.0.0](LICENSE)**. Noncommercial use and modification are permitted under its terms. This is not an unrestricted open-source license. Preserve the [Required Notice](NOTICE), including credit to **Hrshed and the Barpath contributors** and the original repository URL, when distributing copies. The license also defines permitted personal uses and use by qualifying noncommercial organizations; see the full text for its precise terms.

Third-party components retain their own licenses, including their existing commercial-use permissions. Our license does not replace those licenses. The build includes `license.txt`, `NOTICE.txt`, and full runtime dependency texts in `third-party-licenses.txt`; the app footer links to the project attribution and license. `npm run build` generates these files automatically.
