// Its own file, named by path in app.config.ts, so only Expo loads
// expo/config-plugins: the tests that import app.config.ts run without the
// phone app's packages.
const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// With no image, expo-splash-screen writes SplashScreenBackground but leaves the
// launch storyboard on systemBackgroundColor, which is black on a phone set to Dark.
module.exports = function withLaunchGround(config) {
  return withDangerousMod(config, ['ios', (c) => {
    const file = path.join(c.modRequest.platformProjectRoot, c.modRequest.projectName ?? '', 'SplashScreen.storyboard');
    if (fs.existsSync(file)) {
      const xml = fs.readFileSync(file, 'utf8');
      fs.writeFileSync(file, xml.replace('<color key="backgroundColor" systemColor="systemBackgroundColor"/>', '<color key="backgroundColor" name="SplashScreenBackground"/>'));
    }
    return c;
  }]);
};
