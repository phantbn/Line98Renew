#!/usr/bin/env node
/**
 * Cap nhat nhanh App ID (Bundle ID / Application ID), Email lien he & AdMob Publisher ID
 * cho toan bo du an Line98 Renew (capacitor.config.json, codemagic.yaml, docs/index.html, docs/app-ads.txt).
 *
 * Cach dung:
 *   npm run configure -- --id=com.tenban.line98renew --email=support@tenban.com --pub=pub-1234567890123456
 *   (Co the truyen le tung tham so, vi du chi --id=...)
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const args = process.argv.slice(2);

function getArg(name) {
  const prefix = `--${name}=`;
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : null;
}

const newId = getArg("id");
const newEmail = getArg("email");
const newPub = getArg("pub");
const newDev = getArg("dev");

if (!newId && !newEmail && !newPub && !newDev) {
  console.log("Cach dung:");
  console.log("  npm run configure -- --id=com.tenban.line98renew --email=ban@gmail.com --pub=pub-0000000000000000 --dev=\"Ten Nha Phat Trien\"");
  process.exit(0);
}

// 1. Update App ID
if (newId) {
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/i.test(newId)) {
    console.error(`[ERROR] App ID "${newId}" khong dung chuan reverse-DNS (vi du: com.tenban.line98renew).`);
    process.exit(1);
  }

  // capacitor.config.json
  const capPath = path.join(root, "capacitor.config.json");
  const cap = JSON.parse(fs.readFileSync(capPath, "utf8"));
  const oldId = cap.appId;
  cap.appId = newId;
  fs.writeFileSync(capPath, JSON.stringify(cap, null, 2) + "\n", "utf8");
  console.log(`[OK] capacitor.config.json: appId ${oldId} -> ${newId}`);

  // codemagic.yaml
  const cmPath = path.join(root, "codemagic.yaml");
  if (fs.existsSync(cmPath)) {
    let cm = fs.readFileSync(cmPath, "utf8");
    cm = cm.replace(/(bundle_identifier:\s*).+/, `$1${newId}`);
    fs.writeFileSync(cmPath, cm, "utf8");
    console.log(`[OK] codemagic.yaml: bundle_identifier -> ${newId}`);
  }

  // docs/index.html
  const docPath = path.join(root, "docs", "index.html");
  if (fs.existsSync(docPath)) {
    let html = fs.readFileSync(docPath, "utf8");
    html = html.replace(/data-app-id="[^"]*"/g, `data-app-id="${newId}"`);
    html = html.replace(/(<code class="app-id-val">)[^<]*(<\/code>)/g, `$1${newId}$2`);
    fs.writeFileSync(docPath, html, "utf8");
    console.log(`[OK] docs/index.html: App ID -> ${newId}`);
  }
}

// 2. Update Support Email & Developer Name in Privacy Policy
const docPath = path.join(root, "docs", "index.html");
if (fs.existsSync(docPath) && (newEmail || newDev)) {
  let html = fs.readFileSync(docPath, "utf8");
  if (newEmail) {
    html = html.replace(/mailto:[^"']+/g, `mailto:${newEmail}`);
    html = html.replace(/(<span class="support-email">)[^<]*(<\/span>)/g, `$1${newEmail}$2`);
    console.log(`[OK] docs/index.html: Support email -> ${newEmail}`);
  }
  if (newDev) {
    html = html.replace(/(<span class="dev-name">)[^<]*(<\/span>)/g, `$1${newDev}$2`);
    console.log(`[OK] docs/index.html: Developer name -> ${newDev}`);
  }
  fs.writeFileSync(docPath, html, "utf8");
}

// 3. Update AdMob Publisher ID in docs/app-ads.txt
if (newPub) {
  const pubClean = newPub.startsWith("pub-") ? newPub : `pub-${newPub}`;
  const adsTxtPath = path.join(root, "docs", "app-ads.txt");
  const content =
    `# Google AdMob app-ads.txt for Line98 Renew\n` +
    `google.com, ${pubClean}, DIRECT, f08c47fec0942fa0\n`;
  fs.writeFileSync(adsTxtPath, content, "utf8");
  console.log(`[OK] docs/app-ads.txt: publisher -> ${pubClean}`);
}

console.log("\nHoan tat! Neu da tao san thu muc android/ hoac ios/, hay xoa di va chay lai: npm run setup:all");
