# Database

SQLite stores local accounts, sessions, saved locations, and the durable device-action queue in `data/geoteleport.sqlite` by default. `client.js` applies the versioned schema automatically when the server or worker starts. Set `DATA_DIR` to move the database. Keep this directory private and backed up; it contains account and location data.
