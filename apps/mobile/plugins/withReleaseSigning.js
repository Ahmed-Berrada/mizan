// Expo config plugin: sign Android release builds with a key kept outside the repo.
// Gradle reads MIZAN_STORE_FILE / MIZAN_STORE_PASSWORD / MIZAN_KEY_ALIAS / MIZAN_KEY_PASSWORD
// from -P properties (see scripts/build-android.sh). Without them, release falls back to debug signing.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// mizan-release-signing';

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes(MARKER)) return cfg;
    gradle = gradle.replace(
      /signingConfigs\s*\{/,
      `signingConfigs {
        ${MARKER}
        release {
            if (project.hasProperty('MIZAN_STORE_FILE')) {
                storeFile file(MIZAN_STORE_FILE)
                storePassword MIZAN_STORE_PASSWORD
                keyAlias MIZAN_KEY_ALIAS
                keyPassword MIZAN_KEY_PASSWORD
            }
        }`,
    );
    gradle = gradle.replace(
      /(release\s*\{[^}]*?)signingConfig\s+signingConfigs\.debug/,
      `$1signingConfig project.hasProperty('MIZAN_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
    );
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
