# Introduction

Build **GeoTeleport**: a developer location-testing tool that lets you pick GPS coordinates on a map, export `.gpx` files, and simulate GPS locations on USB-connected iPhones/iPads and iOS Simulators — complete with a native SwiftUI Mac app, Supabase accounts, Stripe Pro billing, and AI support chat.

---

## How it works

1. The marketing website (`public/index.html`) lets visitors download `GeoTeleport-macOS-arm64.zip` or create an account.
2. When you click **Set location** in the web dashboard (`public/dashboard.html`), `src/server.js` validates the coordinates (`src/lib/validation.js`) and queues a job in the database — it never blocks HTTP waiting on USB tools.
3. `src/worker.js` claims queued jobs and executes `xcrun` (`src/integrations/apple-devices.js`) on the Mac paired with your iPhone.
4. `GeoTeleport.app` (`Sources/`) provides the native macOS SwiftUI interface with MapKit search, StoreKit 2, and Keychain quota tracking.

---

**Next:** [Project setup →](02-project-setup.md)
