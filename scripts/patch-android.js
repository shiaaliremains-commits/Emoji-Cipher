'use strict';

const fs = require('node:fs');
const path = require('node:path');

const APP_NAME = 'Emoji Cipher';
const rootDir = process.cwd();
const resDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');
const valuesDir = path.join(resDir, 'values');
const anyDpiDir = path.join(resDir, 'mipmap-anydpi-v26');
const bgPngCheck = path.join(resDir, 'mipmap-mdpi', 'ic_launcher_background.png');
const fgPngCheck = path.join(resDir, 'mipmap-mdpi', 'ic_launcher_foreground.png');

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
}

function patchStringsXml() {
  ensureDir(valuesDir);
  const p = path.join(valuesDir, 'strings.xml');
  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="app_name">${APP_NAME}</string>\n    <string name="title_activity_main">${APP_NAME}</string>\n    <string name="package_name">com.app.emojicipher</string>\n    <string name="custom_url_scheme">com.app.emojicipher</string>\n</resources>\n`, 'utf8');
    return;
  }
  let xml = fs.readFileSync(p, 'utf8');
  xml = xml.includes('name="app_name"')
    ? xml.replace(/<string name="app_name">[\s\S]*?<\/string>/, `<string name="app_name">${APP_NAME}</string>`)
    : xml.replace('</resources>', `    <string name="app_name">${APP_NAME}</string>\n</resources>`);
  if (xml.includes('name="title_activity_main"')) {
    xml = xml.replace(/<string name="title_activity_main">[\s\S]*?<\/string>/, `<string name="title_activity_main">${APP_NAME}</string>`);
  }
  fs.writeFileSync(p, xml, 'utf8');
}

function patchColorsXml() {
  ensureDir(valuesDir);
  const p = path.join(valuesDir, 'colors.xml');
  const defaults = [['colorPrimary', '#0c4789'], ['colorPrimaryDark', '#072c58'], ['colorAccent', '#2e98ea']];
  let xml = fs.existsSync(p)
    ? fs.readFileSync(p, 'utf8').replace(/[ \t]*<color name="ic_launcher_background">[\s\S]*?<\/color>[ \t]*\r?\n?/g, '')
    : '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
  for (const [k, v] of defaults) {
    const re = new RegExp(`<color name="${k}">[\\s\\S]*?<\\/color>`);
    xml = re.test(xml) ? xml.replace(re, `<color name="${k}">${v}</color>`) : xml.replace('</resources>', `    <color name="${k}">${v}</color>\n</resources>`);
  }
  fs.writeFileSync(p, xml, 'utf8');
}

function patchAdaptiveIcons() {
  ensureDir(valuesDir);
  fs.writeFileSync(path.join(valuesDir, 'ic_launcher_background.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0a4891</color>\n</resources>\n', 'utf8');
  if (!fs.existsSync(fgPngCheck)) return;
  ensureDir(anyDpiDir);
  const bgRef = fs.existsSync(bgPngCheck) ? '@mipmap/ic_launcher_background' : '@color/ic_launcher_background';
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="${bgRef}"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), xml, 'utf8');
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), xml, 'utf8');
}

if (fs.existsSync(path.join(rootDir, 'android'))) {
  patchStringsXml();
  patchColorsXml();
  patchAdaptiveIcons();
  console.log('Patched Android XML resources.');
}
