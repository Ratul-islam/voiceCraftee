const { existsSync } = require('node:fs');
const { join } = require('node:path');

// Firebase's settings file for Android push notifications (Firebase console → Project settings →
// the Android app com.voicecraftee.app). It's kept out of git: EAS builds get it from the
// GOOGLE_SERVICES_JSON file variable (production, preview and development), local builds from
// frontend/google-services.json. Without either, builds work and simply get no push notifications.
const LOCAL_FILE = 'google-services.json';

/** app.json, plus the Firebase file when there is one */
module.exports = ({ config, projectRoot }) => {
  const file = process.env.GOOGLE_SERVICES_JSON ?? (existsSync(join(projectRoot, LOCAL_FILE)) ? `./${LOCAL_FILE}` : null);
  if (!file) console.warn(`${LOCAL_FILE} is missing: this build can't receive push notifications`);
  return {
    ...config,
    android: { ...config.android, ...(file && { googleServicesFile: file }) },
  };
};
