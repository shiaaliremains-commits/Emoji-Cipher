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
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function patchStringsXml() {
  ensureDir(valuesDir);
  const stringsPath = path.join(valuesDir, 'strings.xml');
  const safeName = escapeXml(APP_NAME);

  if (!fs.existsSync(stringsPath)) {
    const fresh = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<resources>',
      `    <string name="app_name">${safeName}</string>`,
      `    <string name="title_activity_main">${safeName}</string>`,
      '    <string name="package_name">com.app.emojicipher</string>',
      '    <string name="custom_url_scheme">com.app.emojicipher</string>',
      '</resources>',
      ''
    ].join('\n');
    fs.writeFileSync(stringsPath, fresh, 'utf8');
    return;
  }

  let xml = fs.readFileSync(stringsPath, 'utf8');
  if (xml.includes('name="app_name"')) {
    xml = xml.replace(/<string name="app_name">[\s\S]*?<\/string>/, `<string name="app_name">${safeName}</string>`);
  } else {
    xml = xml.replace('</resources>', `    <string name="app_name">${safeName}</string>\n</resources>`);
  }
  if (xml.includes('name="title_activity_main"')) {
    xml = xml.replace(/<string name="title_activity_main">[\s\S]*?<\/string>/, `<string name="title_activity_main">${safeName}</string>`);
  }
  fs.writeFileSync(stringsPath, xml, 'utf8');
}

function patchColorsXml() {
  ensureDir(valuesDir);
  const colorsPath = path.join(valuesDir, 'colors.xml');
  const defaults = [
    ['colorPrimary', '#0e4d92'],
    ['colorPrimaryDark', '#082f5e'],
    ['colorAccent', '#38a8f0']
  ];

  if (!fs.existsSync(colorsPath)) {
    const lines = [
      '<?xml version="1.0" encoding="utf-8"?>',
      '<resources>',
      ...defaults.map(([k, v]) => `    <color name="${k}">${v}</color>`),
      '</resources>',
      ''
    ];
    fs.writeFileSync(colorsPath, lines.join('\n'), 'utf8');
    return;
  }

  let xml = fs.readFileSync(colorsPath, 'utf8');
  xml = xml.replace(/[ \t]*<color name="ic_launcher_background">[\s\S]*?<\/color>[ \t]*\r?\n?/g, '');

  for (const [name, hex] of defaults) {
    const pattern = new RegExp(`<color name="${name}">[\\s\\S]*?<\\/color>`);
    if (pattern.test(xml)) {
      xml = xml.replace(pattern, `<color name="${name}">${hex}</color>`);
    } else {
      xml = xml.replace('</resources>', `    <color name="${name}">${hex}</color>\n</resources>`);
    }
  }
  fs.writeFileSync(colorsPath, xml, 'utf8');
}

function patchLauncherBackgroundXml() {
  ensureDir(valuesDir);
  const bgXmlPath = path.join(valuesDir, 'ic_launcher_background.xml');
  const bgXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '    <color name="ic_launcher_background">#06438e</color>',
    '</resources>',
    ''
  ].join('\n');
  fs.writeFileSync(bgXmlPath, bgXml, 'utf8');
}

function patchAdaptiveIcons() {
  if (!fs.existsSync(fgPngCheck)) return;

  ensureDir(anyDpiDir);
  const bgRef = fs.existsSync(bgPngCheck)
    ? '@mipmap/ic_launcher_background'
    : '@color/ic_launcher_background';

  const adaptiveXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    `    <background android:drawable="${bgRef}"/>`,
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>',
    '</adaptive-icon>',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
}

if (fs.existsSync(path.join(rootDir, 'android'))) {
  patchStringsXml();
  patchColorsXml();
  patchLauncherBackgroundXml();
  patchAdaptiveIcons();
  console.log('Android XML resources & adaptive icon config patched.');
} else {
  console.log('Android directory not found; skipping patch.');
}
