const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const errors = [];

// 1. Forbidden / outdated branding & contact leftovers
const checks = [
  'www/index.html',
  'README.md',
  'README.ru.md',
  'android/app/src/main/AndroidManifest.xml'
];
const forbiddenRe = /takedakmori|untaken330|\bUNTAKEN\b|Sayvver|SlavaSaver|Slava Saver/i;
for (const rel of checks) {
  const txt = fs.readFileSync(path.join(root, rel), 'utf8');
  const m = txt.match(forbiddenRe);
  if (m) errors.push(`${rel}: forbidden leftover "${m[0]}"`);
}

// 2. Ensure AndroidManifest does NOT request INTERNET
const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
if (/<uses-permission[^>]+android\.permission\.INTERNET/.test(manifest)) {
  errors.push('AndroidManifest.xml still declares android.permission.INTERNET');
}

// 3. Ensure raw dataUrl is never interpolated directly into <img src="...">
if (/<img[^>]+src="\$\{(?:p|ph|pL|pR)\.dataUrl\}"/.test(html)) {
  errors.push('www/index.html has unescaped raw dataUrl in <img src="...">');
}

// 4. Validate JSON-LD block
const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
if (!ldMatch) {
  errors.push('www/index.html missing JSON-LD block');
} else {
  try {
    const ld = JSON.parse(ldMatch[1]);
    const nodes = Array.isArray(ld['@graph']) ? ld['@graph'] : [ld];
    const appNode = nodes.find(n => n && n['@type'] === 'SoftwareApplication');
    if (!appNode) errors.push('JSON-LD missing SoftwareApplication node');
    const personNode = nodes.find(n => n && n['@type'] === 'Person') || (appNode && appNode.author);
    if (personNode && typeof personNode.email === 'string' && personNode.email.startsWith('mailto:')) {
      errors.push('JSON-LD Person email should not include mailto: prefix');
    }
  } catch (e) {
    errors.push('Invalid JSON-LD: ' + e.message);
  }
}

// 5. Ensure inline JS compiles cleanly
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (!scripts.length) {
  errors.push('www/index.html missing inline <script>');
} else {
  scripts.forEach((s, idx) => {
    try { new vm.Script(s[1], { filename: `www/index.html#script${idx + 1}` }); }
    catch (e) { errors.push(`Inline script #${idx + 1} syntax error: ${e.message}`); }
  });
}

// 6. Ensure viewport does not block zoom
if (/maximum-scale=1\.0|user-scalable=no/i.test(html)) {
  errors.push('Viewport meta tag still restricts pinch-to-zoom');
}

// 6b. Ensure portions.js is loaded in index.html
if (!html.includes('<script src="portions.js"></script>')) errors.push('www/index.html does not load portions.js');


// 6c. Validate PWA manifest & Service Worker assets exist
const manifestPath = path.join(root, 'www/manifest.webmanifest');
const swPath = path.join(root, 'www/sw.js');
if (!fs.existsSync(manifestPath)) errors.push('Missing www/manifest.webmanifest');
else {
  try {
    const mf = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!Array.isArray(mf.icons) || !mf.icons.length) errors.push('manifest.webmanifest missing icons');
    for (const ic of mf.icons || []) {
      const ip = path.join(root, 'www', ic.src.replace(/^\.\//, ''));
      if (!fs.existsSync(ip)) errors.push(`Missing manifest icon: ${ic.src}`);
    }
  } catch (e) { errors.push('Invalid manifest.webmanifest: ' + e.message); }
}
if (!fs.existsSync(swPath)) errors.push('Missing www/sw.js');
else {
  const swTxt = fs.readFileSync(swPath, 'utf8');
  try { new vm.Script(swTxt, { filename: 'www/sw.js' }); }
  catch (e) { errors.push('www/sw.js syntax error: ' + e.message); }
  const arrMatch = swTxt.match(/const ASSETS = \[([\s\S]*?)\];/);
  if (!arrMatch) errors.push('www/sw.js missing ASSETS list');
  else {
    const items = [...arrMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    for (const it of items) {
      if (it === './') continue;
      const fp = path.join(root, 'www', it.replace(/^\.\//, ''));
      if (!fs.existsSync(fp)) errors.push(`www/sw.js references missing asset: ${it}`);
    }
  }
}

// 7. Ensure version consistency across package.json, build.gradle, index.html
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
const gMatch = gradle.match(/versionName\s+"([^"]+)"/);
if (!gMatch || gMatch[1] !== pkg.version) {
  errors.push(`Version mismatch: package.json=${pkg.version}, build.gradle=${gMatch ? gMatch[1] : 'missing'}`);
}
if (!html.includes(`"softwareVersion": "${pkg.version}"`)) {
  errors.push(`Version mismatch: JSON-LD softwareVersion does not match package.json=${pkg.version}`);
}

if (errors.length) {
  console.error('Static check FAILED:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log(`Static check PASSED (v${pkg.version}, JSON-LD OK, inline JS OK, 0 leftovers, offline manifest OK)`);
