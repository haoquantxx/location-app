# Setup

## Requirements

- macOS 14 or later on Apple silicon
- Node.js 22.13 or newer (uses the built-in `node:sqlite` module)
- Xcode and the Swift command-line tools

## Local database and account setup

No cloud database, mail service, or project keys are needed. The app creates `data/geoteleport.sqlite` and applies its schema on the first server or worker start. The database stores local account password hashes, sessions, saved places, and job history. It is ignored by Git.

Optionally copy `.env.example` to `.env` to change `HOST`, `PORT`, `APP_BASE_URL`, or `DATA_DIR`:

```sh
cp .env.example .env
```

## Start the web app

Run the API/web process and background worker in separate terminal windows:

```sh
npm start
```

```sh
npm run worker
```

Open <http://127.0.0.1:8787>, choose **Sign up**, and create a local account. The workspace lives at <http://127.0.0.1:8787/app>. `HOST` is restricted to loopback because device commands run locally on the Mac. There is no email delivery; to reset an account password on this Mac, run `npm run reset-password -- your@email.com` and follow the prompt.

## Connect devices

- Start an iOS Simulator from Xcode, then choose **Refresh** in the workspace.
- For a physical iPhone or iPad, pair it with Xcode, accept **Trust This Computer**, and enable Developer Mode if iOS prompts.
- Select a place or enter coordinates, choose the device, and select **Set location**. Use **Reset to real GPS** when finished.
- The worker claims actions atomically from SQLite. Open **Activity** to see queued, running, completed, failed, and retried jobs.

## Build and package the native Mac app

```sh
./build.sh
./package-app.sh
```

The download archive is written to `public/downloads/GeoTeleport-macOS-arm64.zip`. Move the app to Applications. This local build is ad-hoc signed rather than Apple notarized; Control-click the app and choose **Open** the first time.

## Static marketing site

The marketing site is served by `src/server.js` alongside the dashboard, or can be hosted statically. Accounts and workspace data are stored locally by the Node server. A static host can distribute the Mac ZIP but cannot run accounts, the local database, or the device-control worker.

