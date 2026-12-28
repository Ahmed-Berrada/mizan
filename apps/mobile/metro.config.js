const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// SQLite and the barcode reader ship WebAssembly for the web app; served from my own server.
config.resolver.assetExts.push('wasm');

module.exports = config;
