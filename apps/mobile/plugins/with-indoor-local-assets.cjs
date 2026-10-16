// SPDX-License-Identifier: MIT
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require("@expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

/** Only the isolated indoor Android variant loads its bundled Worker on loopback. */
module.exports = function withIndoorLocalAssets(config) {
  config = withAndroidManifest(config, android => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(android.modResults);
    application.$["android:networkSecurityConfig"] = "@xml/walkthu_indoor_network_security";
    application.$["android:usesCleartextTraffic"] = "false";
    return android;
  });
  return withDangerousMod(config, ["android", async android => {
    const directory = path.join(android.modRequest.platformProjectRoot, "app/src/main/res/xml");
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, "walkthu_indoor_network_security.xml"), `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`);
    return android;
  }]);
};
