# GeoTeleport

GeoTeleport combines a native Mac location controller, a local web dashboard, and a marketing/download site. It follows the same project boundaries and visual language as music-migrate.

## Get the Mac app

Download [GeoTeleport for macOS](public/downloads/GeoTeleport-macOS-arm64.zip). The current archive targets Apple silicon and macOS 14 or later. See [SETUP.md](SETUP.md) for installation and the local web workspace setup.

## Run the full-stack workspace

The local Node server runs on the Mac paired with the iPhone, iPad, or Simulator. SQLite stores accounts, saved places, and queued jobs on that Mac. No cloud database account or project keys are required.

1. Install Node.js 22.13 or newer.
2. Optionally copy `.env.example` to `.env` to change the local server settings.
3. Run `npm start` and `npm run worker` in separate terminals. The SQLite database and schema are created automatically in `data/`.
4. Open <http://127.0.0.1:8787>. Create a local account, then open the workspace at <http://127.0.0.1:8787/app>.

The worker uses Apple’s `xcrun simctl` and `xcrun devicectl` tools on this Mac. The native app remains available with `./build.sh`.

## Product features

- Search and select a location, enter exact coordinates, and export GPX waypoints.
- Discover iOS Simulators and paired iPhones/iPads on the local Mac.
- Queue location set/reset actions and follow their progress in the dashboard.
- Save favorite locations in the local per-user SQLite database.
- Use the native SwiftUI app without a web account; the account is for the web workspace.

See [ARCHITECTURE.md](ARCHITECTURE.md), [docs/api-routes.md](docs/api-routes.md), and [CHANGELOG.md](CHANGELOG.md) for project details. Keep `data/` private and out of Git; it contains account and location data.

