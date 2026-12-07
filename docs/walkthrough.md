# Chronological Build Journal — GeoTeleport (From Empty Folder to Finished Mac + Web App)

> **How to read this notebook:** Read it top to bottom like sitting next to a developer building **GeoTeleport** from zero. Whenever we start typing **File A** and hit a missing dependency, we **pause File A**, jump over to write **File B** (explaining every function in it), and then **return to File A** to plug it in.

---

## Session 1: Empty Folder & Starting `src/server.js`

1. **Create `package.json`, `.gitignore`, and `.env` link**
   - Create `location app/`, add `dev`, `start`, `worker`, `reset-password`, `test` scripts to `package.json`, and link `.env -> ../.env`.

2. **Open `src/server.js` (Attempt #1) — Hit Roadblock #1 (`src/lib/`)**
   - Immediately, `server.js` needs `config.port`, structured logs, JSON response helpers, and coordinate validation.
   - **Pause `src/server.js` → Build all 4 `src/lib/` files:**
     - **`src/lib/config.js`:** `loadEnv(file)` — Loads `.env` and exports `host`, `port`, `appBaseUrl`, `dataDir`, `databaseReady`.
     - **`src/lib/logger.js`:** `write(level, message, details)` — Outputs structured JSON logs (`info`, `warn`, `error`).
     - **`src/lib/http.js`:** `sendJson`, `sendError`, `readBody`, `parseCookies`, `safeEqual`, `setCookie`.
     - **`src/lib/validation.js`:** `coordinate(input)` (checks `-90..90`, `-180..180`) and `text(value, label, max)`.

---

## Session 2: Building Both Databases (Local SQLite + Cloud Supabase)

3. **Jump back to `src/server.js` — Hit Roadblock #2 (Persistence)**
   - GeoTeleport needs to work **offline on your Mac** (SQLite) AND track **cloud accounts & paid Pro users** (Supabase).
   - **Pause `src/server.js` → Build `src/db/` and `supabase/schema.sql`:**
     - **`src/db/migrations/20261206100000_geoteleport_core.sql` + `src/db/client.js`** — Opens `data/geoteleport.sqlite` in WAL mode, runs the SQL migration, exports `db` and `transaction(fn)`.
     - **`src/db/repositories/users.js`:** `hashToken`, `byEmail`, `create`, `createSession`, `findSession`, `deleteSession`, `changePassword`.
     - **`src/db/repositories/favorites.js`:** `list`, `create`, `remove`.
     - **`src/db/repositories/jobs.js`:** `list`, `enqueue`, `claim(workerId)`, `complete(jobId, workerId)`, `fail(jobId, workerId, error)`.
     - **`supabase/schema.sql`** — Run in Supabase SQL Editor (`profiles`, `subscriptions`, `favorites`, `location_jobs`, `bug_reports` with `ENABLE` + `FORCE ROW LEVEL SECURITY`).
     - **`src/db/supabase-store.js`:** `isJwt`, `createSupabaseStore`, `configured`, `request`, `authRequest`, plus `authSignup`, `authSignin`, `authGetUser`, `addBugReport`, `getSubscription`, `saveSubscription`.
     - *(Bonus CLI helper built right after `users.js`):* **`src/cli/reset-password.js`** (`hidden`, `onKey`, `cleanup`, `main`) so you can reset a local password safely from Terminal.

---

## Session 3: Auth, Device Control, Stripe, AI & GPX

4. **Jump back to `src/server.js` — Hit Roadblock #3 (Auth & External Integrations)**
   - **Pause `src/server.js` → Build:**
     - **`src/api/auth.js`:** `secure`, `csrfCookie`, `setSession`, `clearCookies`, `requireCsrf`, `passwordHash`, `passwordMatches`, `currentUser` (checks Supabase Auth JWT first if configured, else SQLite), `requireUser`, `route`.
     - **`src/integrations/apple-devices.js`:** `xcrun(args, timeout)`, `listSimulators()`, `listPhysicalDevices()`, `list()`, `setLocation(job)`, `clearLocation(job)`.
     - **`src/integrations/payments/stripe.js`:** `createCheckoutSession(...)`, `verifyWebhook(rawBody, signatureHeader, secret)`.
     - **`src/ai/index.js`:** `settings()`, `chat({ message, provider, fetchImpl })` (single switch for `openai`, `anthropic`, `gemini`).
     - **`src/storage/gpx.js`:** `escapeXml(value)`, `waypoint({ name, latitude, longitude, timestamp })`.

---

## Session 4: Services (Rule #2), Worker, Thin Routes & Finishing `src/server.js`

5. **Open `src/api/routes.js` — Pause to build `src/services/` first (Rule #2: never touch `src/db/` from `routes.js`!)**
   - **`src/services/locations.js`:** `list(user)`, `save(user, input)`, `remove(user, id)`.
   - **`src/services/location-jobs.js`:** `enqueue(user, input)`, `list(user)`.
   - **`src/services/billing.js`:** `getBillingStatus(user)`, `createCheckout(user, opts)`, `handleWebhook(raw, signature)`, `isSupabaseConfigured()`.
   - **`src/services/support.js`:** `submitBug(user, input)`, `askSupport({ message, provider })`, `isAiConfigured()`.

6. **Build the Background Worker (`src/jobs/handlers/location.js` → `src/worker.js`):**
   - `location.js`: `handle(job)` calls `apple-devices.clearLocation(job)` or `setLocation(job)`.
   - `worker.js`: `run()` loops continuously, claiming jobs via `jobs.claim(workerId)` and calling `handle(job)`.

7. **Finish `src/api/routes.js` (`route(req, res, pathname)`) and `src/server.js` (`serveStatic(req, res, pathname)`):**
   - Notice in `server.js`: `requireCsrf(req)` protects every `POST` route **except** `/api/billing/webhook` (which is verified by Stripe's HMAC signature instead).

---

## Session 5: Website (`public/`)

8. **Build CSS & HTML/JS in order:**
   - `css/landing.css`, `css/auth.css`, `css/app.css`.
   - `index.html` + `js/landing.js` (`read`, `visible`, `fillCopy`, `el`, `renderSteps`, `renderLadder`, `renderGroup`, `renderVersus`, `scoreCell`, `renderTable`, `renderServices`, `renderTrust`, `renderFaq`, `songRow`, `routeEnd`, `renderHowServices`, `renderDemo`, `showScene`, `restartTimer`).
   - `auth.html` + `js/auth-ui.js` (`escapeHtml`, `authFetch`, `renderMenu`, `message`, `renderAuth`, `signOut`, `onSubmit`, `boot`, `mode`).
   - `dashboard.html` + `js/dashboard.js` (`api`, `toast`, `number`, `setPlace`, `readCoordinateFields`, `updateActions`, `placeButton`, `renderPresets`, `locationRow`, `renderFavorites`, `renderDevices`, `renderJobs`, `loadAll`, `refreshDevices`, `selectedDevice`, `enqueue`, `saveFavorite`, `removeFavorite`, `navigate`, `loadJobs`, `boot`, plus `initGeoPortfolioWidgets` with `getCsrf`, `postJson`, `toggle` for Upgrade Pro, Bug Modal, and Floating Support Chat).
   - `setup.html`, `privacy.html`, `terms.html`.

---

## Session 6: Native Swift Mac App (`Sources/`) & Final Tests

9. **Build `Sources/Shared/` first (used by the Mac app):**
   - `Models.swift` (`distanceMeters`, `toGPXDocument`, `suggestedCooldownDescription`, `formatDistance`, `parse`, `parseComponent`) → `SearchService.swift` (`hash`, `updateQuery`, `clearSuggestions`, `completerDidUpdateResults`, `completer`, `resolve`, `reverseGeocode`, `makeResolvedPlace`, `deduplicated`) → `KeychainQuotaStore.swift` (`load`, `save`, `computeSignature`, `verify`, `readFileOrDefaults`, `writeFileAndDefaults`, `readKeychain`, `writeKeychain`) → `StoreManager.swift` (`recordSuccessfulTeleport`, `grantConsumableCredits`, `loadProducts`, `purchaseSingleTeleport`, `purchaseMonthlySubscription`, `purchase`, `restorePurchases`, `refreshPurchasedEntitlements`, `observeTransactionUpdates`, `handleVerifiedTransaction`) → `PaywallSheetView.swift` (`balanceStat`) → `RemoteBridgeProtocol.swift`.
10. **Build `Sources/GeoTeleportMac/` in dependency order:**
    - `DeviceService.swift` (`runCommand`, `discoverDevices`, `sortRank`, `fetchPhysicalDevices`, `fetchSimulators`, `formatSimulatorRuntime`, `teleport`, `clearSimulation`, `setPhysicalDeviceLocation`, `clearPhysicalDeviceLocation`, `setSimulatorLocation`, `clearSimulatorLocation`, `bootSimulator`, `openAppleMapsOnSimulator`, `enableOrRevealDeveloperMode`, `rebootPhysicalDevice`, `extractDevicectlError`, `collectLocalizedDescriptions`, `classifyError`, `findPymobiledevice3`) → `MacBonjourServer.swift` (`start`, `stop`, `handleConnection`) → `MacViewModel.swift` (`startAutoRefresh`, `refreshDevices`, `selectCoordinateOnMap`, `selectSavedSpot`, `applyManualCoordinateFields`, `nudgeTarget`, `centerMapOnTarget`, `onSearchQueryChanged`, `submitSearchQuery`, `chooseSuggestion`, `applyResolvedPlace`, `teleportNow`, `quickTeleport`, `resetToRealGPS`, `openDeveloperModeWizard`, `triggerDeveloperModeFromMac`, `rebootDeviceFromMac`, `bootSimulator`, `openSimulatorMaps`, `resolveTargetDevices`, `setupBonjourCompanionBridge`, `toggleFavoriteForCurrentTarget`, `saveCoordinateToFavorites`, `removeFavorite`, `clearHistory`, `copyCoordinate`, `recordHistory`, `loadPersistedState`, `savePersistedState`) → `GeoTeleportApp.swift` (`region(around:)`).
11. **Package & Verify:** Run `./build.sh && ./package-app.sh` (creates `public/downloads/GeoTeleport-macOS-arm64.zip`) and `npm test` → **10/10 passing**!
