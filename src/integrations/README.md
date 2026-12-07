# Integrations

`apple-devices.js` discovers iOS devices and invokes Apple's `xcrun simctl` and `xcrun devicectl` commands using argument arrays. Keep shell interpolation out of device commands. The dashboard server and worker must run on the Mac paired with the target devices.
