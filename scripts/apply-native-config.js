#!/usr/bin/env node
/**
 * Tu dong dong bo AdMob App ID, Banner ID, Interstitial ID, Rewarded ID, ATT & SKAdNetwork
 * tu native-config/admob-ids.json vao:
 *  1) www/js/native-bridge.js
 *  2) android/app/src/main/AndroidManifest.xml (neu da chay cap add android)
 *  3) ios/App/App/Info.plist (neu da chay cap add ios)
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const cfgPath = path.join(root, "native-config", "admob-ids.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));

// 1. Update www/js/native-bridge.js
const bridgePath = path.join(root, "www", "js", "native-bridge.js");
if (fs.existsSync(bridgePath)) {
  let js = fs.readFileSync(bridgePath, "utf8");
  const cooldown = Number.isFinite(Number(cfg.interstitialCooldownSec))
    ? Number(cfg.interstitialCooldownSec)
    : 60;
  const block = `// === BEGIN_ADMOB_CONFIG ===
  const AD_CONFIG = {
    isTesting: ${Boolean(cfg.isTesting)},
    interstitialCooldownSec: ${cooldown},
    android: {
      bannerAdId: "${cfg.android.bannerAdId}",
      interstitialAdId: "${cfg.android.interstitialAdId}",
      rewardedAdId: "${cfg.android.rewardedAdId}"
    },
    ios: {
      bannerAdId: "${cfg.ios.bannerAdId}",
      interstitialAdId: "${cfg.ios.interstitialAdId}",
      rewardedAdId: "${cfg.ios.rewardedAdId}"
    }
  };
  // === END_ADMOB_CONFIG ===`;

  js = js.replace(/\/\/ === BEGIN_ADMOB_CONFIG ===[\s\S]*?\/\/ === END_ADMOB_CONFIG ===/, block);
  fs.writeFileSync(bridgePath, js, "utf8");
  console.log("[OK] Updated www/js/native-bridge.js");
}

// 2. Patch AndroidManifest.xml (AdMob App ID + Portrait lock)
const manifestPath = path.join(root, "android", "app", "src", "main", "AndroidManifest.xml");
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, "utf8");
  const metaTag = `        <meta-data\n            android:name="com.google.android.gms.ads.APPLICATION_ID"\n            android:value="${cfg.android.appId}" />`;

  if (xml.includes("com.google.android.gms.ads.APPLICATION_ID")) {
    xml = xml.replace(
      /<meta-data[\s\S]*?com\.google\.android\.gms\.ads\.APPLICATION_ID[\s\S]*?\/>/,
      metaTag.trim()
    );
  } else {
    xml = xml.replace("</application>", `${metaTag}\n    </application>`);
  }

  // Force portrait orientation on MainActivity for optimal 9x9 board layout
  if (!xml.includes("android:screenOrientation")) {
    xml = xml.replace(
      'android:name=".MainActivity"',
      'android:name=".MainActivity"\n            android:screenOrientation="portrait"'
    );
  }

  fs.writeFileSync(manifestPath, xml, "utf8");
  console.log("[OK] Patched android/app/src/main/AndroidManifest.xml");
} else {
  console.log("[INFO] android/ folder not found yet (run npx cap add android first).");
}

// 2b. Nang minSdkVersion = 24, compileSdkVersion = 36, targetSdkVersion = 36
const varsPath = path.join(root, "android", "variables.gradle");
if (fs.existsSync(varsPath)) {
  let gradleVars = fs.readFileSync(varsPath, "utf8");
  gradleVars = gradleVars
    .replace(/minSdkVersion\s*=\s*(\d+)/, (m, v) => (Number(v) < 24 ? "minSdkVersion = 24" : m))
    .replace(/compileSdkVersion\s*=\s*(\d+)/, (m, v) => (Number(v) < 36 ? "compileSdkVersion = 36" : m))
    .replace(/targetSdkVersion\s*=\s*(\d+)/, (m, v) => (Number(v) < 36 ? "targetSdkVersion = 36" : m));
  fs.writeFileSync(varsPath, gradleVars, "utf8");
  console.log("[OK] Patched android/variables.gradle (minSdk=24, compile/targetSdk=36)");
}

// 2c. Cho phep AGP build voi compileSdk 36 khong bi chan canh bao
const gradlePropsPath = path.join(root, "android", "gradle.properties");
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, "utf8");
  if (!props.includes("android.suppressUnsupportedCompileSdk")) {
    props += "\nandroid.suppressUnsupportedCompileSdk=36\n";
    fs.writeFileSync(gradlePropsPath, props, "utf8");
    console.log("[OK] Added android.suppressUnsupportedCompileSdk=36");
  }
}

// 2d. Tu dong tang versionCode & dong bo versionName trong android/app/build.gradle
const appGradlePath = path.join(root, "android", "app", "build.gradle");
if (fs.existsSync(appGradlePath)) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const runNum = Number(process.env.GITHUB_RUN_NUMBER || 0);
  const nextVersionCode = Math.max(2, runNum);
  const nextVersionName = pkg.version || "1.0.1";

  let appGradle = fs.readFileSync(appGradlePath, "utf8");
  appGradle = appGradle
    .replace(/versionCode\s+\d+/, `versionCode ${nextVersionCode}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${nextVersionName}"`);
  fs.writeFileSync(appGradlePath, appGradle, "utf8");
  console.log(`[OK] Patched build.gradle (versionCode=${nextVersionCode}, versionName=${nextVersionName})`);
}


// 3. Patch ios/App/App/Info.plist (GADApplicationIdentifier + ATT + SKAdNetwork + Portrait)
const plistPath = path.join(root, "ios", "App", "App", "Info.plist");
if (fs.existsSync(plistPath)) {
  let plist = fs.readFileSync(plistPath, "utf8");
  const iosSnippetPath = path.join(root, "native-config", "Info.plist.snippet.xml");
  let snippet = fs.readFileSync(iosSnippetPath, "utf8")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace("ca-app-pub-3940256099942544~1458002511", cfg.ios.appId)
    .trim();

  if (plist.includes("GADApplicationIdentifier")) {
    plist = plist.replace(
      /(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]*(<\/string>)/,
      `$1${cfg.ios.appId}$2`
    );
  } else {
    plist = plist.replace("</dict>\n</plist>", `${snippet}\n</dict>\n</plist>`);
  }

  fs.writeFileSync(plistPath, plist, "utf8");
  console.log("[OK] Patched ios/App/App/Info.plist");
} else {
  console.log("[INFO] ios/ folder not found yet (run npx cap add ios first).");
}
