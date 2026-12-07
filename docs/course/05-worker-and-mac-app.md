# Device worker, GPX & Swift Mac app

Wire up Apple device control (`apple-devices.js`), GPX export (`gpx.js`), the background worker (`src/worker.js`), AI support chat (`src/ai/index.js`), and the native Swift Mac app (`Sources/`).

By the end of this page queued location changes execute cleanly in a background worker and the native `GeoTeleport.app` compiles into a downloadable `.zip`.

---

### Step 1: Storage, Device Control & Worker

- `src/storage/gpx.js` — `waypoint({ name, latitude, longitude })` outputs standard GPX 1.1 XML (`GET /api/export/gpx`).
- `src/integrations/apple-devices.js` — Runs `xcrun` (`simctl` and `devicectl`) to list connected iPhones/Simulators and apply or clear simulated GPS locations.
- `src/jobs/handlers/location.js` + `src/worker.js` — `worker.js` claims queued jobs (`jobs.claim(workerId)`) and calls `handle(job)` → `apple-devices.setLocation(job)`.

### Step 2: AI Support (`src/ai/index.js`)

Single `switch` supporting `openai`, `anthropic`, and `gemini` (plus a helpful offline fallback when no key is set).

### Step 3: Native Swift Mac App (`Sources/`)

- `Sources/Shared/` — `Models.swift`, `SearchService.swift` (MapKit), `KeychainQuotaStore.swift`, `StoreManager.swift` (StoreKit 2), `PaywallSheetView.swift`.
- `Sources/GeoTeleportMac/` — `DeviceService.swift`, `MacBonjourServer.swift`, `MacViewModel.swift`, `GeoTeleportApp.swift`.
- Build & package with `./build.sh && ./package-app.sh` → produces `public/downloads/GeoTeleport-macOS-arm64.zip`.

---

## Check

```bash
cd "/Users/hao/Desktop/all my projects/location app"
npm test
```

You should see `✔ waypoint generates valid GPX XML for coordinates` and `✔ ai.chat returns helpful fallback when no API key is configured`.

---

**Previous:** [← Auth, billing & services](04-auth-and-billing.md) · **Next:** [Website, dashboard & tests →](06-website-and-tests.md)
