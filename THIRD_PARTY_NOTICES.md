# Third-party components

This application uses existing libraries; retain their notices when distributing a build.

| Component | Use | License / source |
| --- | --- | --- |
| visloc-rs / visloc-wasm | Browser VIO, worker, device profiles, adapted capture/sensor conventions | MIT or Apache-2.0; [upstream](https://github.com/rsasaki0109/visloc-rs) |
| OpenCV.js via @techstark/opencv-js | Optical flow, corners, masks, homographies | Apache-2.0; [distribution](https://github.com/TechStark/opencv-js) |
| ml-matrix | SVD for plane fitting | MIT; [upstream](https://github.com/mljs/matrix) |
| React / React DOM | UI | MIT; [upstream](https://github.com/facebook/react) |
| i18next / react-i18next | Offline UI translations and device-language selection | MIT; bundled runtime license texts in `third-party-licenses.txt` |
| Chart.js | Velocity plots | MIT; [upstream](https://github.com/chartjs/Chart.js) |
| idb | IndexedDB wrapper | ISC; [upstream](https://github.com/jakearchibald/idb) |
| React Hook Form | Program editor form and repeated fields | MIT; [upstream](https://github.com/react-hook-form/react-hook-form) |
| Zod | Strict program validation and JSON Schema generation | MIT; [upstream](https://github.com/colinhacks/zod) |
| React Router | Static-host-compatible hash navigation | MIT; [upstream](https://github.com/remix-run/react-router) |
| Vite / vite-plugin-pwa / Workbox | Build and offline app | MIT (Vite/plugin), MIT (Workbox); package notices retained in dependencies |
| resvg-js | Build-time icon rasterization | MPL-2.0; [upstream](https://github.com/thx/resvg-js) |

VIO reference source revision: `db298b37d7971f6b5627390a646efebaee155672`.
Vendored upstream license texts are in `public/vendor/vio/LICENSE-MIT` and `LICENSE-APACHE`.
The original capture implementation is retained at `public/vendor/vio/source/app.js` for attribution and comparison; it is not executed and is excluded from precaching. Sensor conventions, timing, sync thresholds, and main-camera selection in `src/capture/` are adapted from that implementation. The vendor manifest identifies every downloaded file and its exact checksum.

The shipped browser WASM distribution is independently hash-pinned. Its generated multithreading helper comes from wasm-bindgen-rayon, retaining its upstream source comments. `public/vendor/vio/NOTICE-basalt.txt` preserves the port's provenance notices, including the upstream Basalt BSD-3-Clause notice; `LICENSE-basalt` preserves the configuration's license. The full source and rebuild instructions are available in the upstream repository, including `bindings/wasm/README.md`.

The exact reference `bindings/wasm/Cargo.lock` is retained under `public/vendor/vio/source`. `rust-third-party-licenses.txt` preserves the packaged license texts for that locked graph; `rust-license-inventory.json` records crate archive URLs, verified Cargo checksums, and included notice paths. The bundle deliberately includes optional and native-only locked packages for completeness; that does not mean those packages are compiled into the browser WASM. To refresh it, run `python3 scripts/vio-notices.py` after updating the reference lockfile. This uses network downloads only at maintenance time, never in the app or normal builds.

No YOLO weights, proprietary models, or ADVIO demo recordings are bundled. The displayed sample curve is generated locally from an analytic motion profile.

The offline exercise name/equipment/muscle catalog is derived from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), revision `eeaaab2f1ce627b2f543fc0ca3f4d7b2c13548d9`, under the Unlicense. The original dedication is included in `public/exercise-catalog-license.txt`. No exercise images are included.

Strength Level is an independent external comparison resource. Its standards, models, numerical tables, and exercise database are not bundled or scraped. Outbound standards links are not an affiliation or a local performance rating. See https://strengthlevel.com/data-licensing.
