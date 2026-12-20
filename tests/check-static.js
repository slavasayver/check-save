const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const coreTxt = fs.readFileSync(path.join(root, 'www/core.js'), 'utf8');
const errors = [];

// 1. Validate core.js compiles cleanly and enforces physical macro limits
try { new vm.Script(coreTxt, { filename: 'www/core.js' }); }
catch (e) { errors.push(`www/core.js syntax error: ${e.message}`); }
if (!/const MAX_MACRO_PER_100G = 100;/.test(coreTxt)) {
  errors.push('www/core.js MAX_MACRO_PER_100G must be 100');
}
if (!/const MAX_KCAL_PER_100G = 900;/.test(coreTxt)) {
  errors.push('www/core.js MAX_KCAL_PER_100G must be 900');
}

// 2. Ensure AndroidManifest does NOT request INTERNET and blocks cloud/D2D extraction
const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
if (/<uses-permission[^>]+android\.permission\.INTERNET/.test(manifest)) {
  errors.push('AndroidManifest.xml still declares android.permission.INTERNET');
}
if (!/android:allowBackup="false"/.test(manifest)) {
  errors.push('AndroidManifest.xml must keep android:allowBackup="false"');
}
if (!/android:dataExtractionRules="@xml\/data_extraction_rules"/.test(manifest)) {
  errors.push('AndroidManifest.xml missing android:dataExtractionRules');
}
if (!fs.existsSync(path.join(root, 'android/app/src/main/res/xml/data_extraction_rules.xml'))) {
  errors.push('Missing android/app/src/main/res/xml/data_extraction_rules.xml');
}

// 3. Ensure raw .dataUrl is never interpolated into <img src="..."> without safeImageUrl()
for (const m of html.matchAll(/<img[^>]+src="([^"]*dataUrl[^"]*)"/g)) {
  if (!m[1].includes('safeImageUrl(')) {
    errors.push(`www/index.html has unescaped dataUrl in <img src="${m[1]}">`);
  }
}

// 4. Ensure production debug global is not exposed
if (/window\.__CheckSaveDebug\s*=/.test(html)) {
  errors.push('www/index.html still exposes window.__CheckSaveDebug');
}

// 5. Ensure unencrypted backups are not written to public DOCUMENTS
if (/writeFile\([^)]*directory:\s*['"]DOCUMENTS['"]/.test(html)) {
  errors.push('www/index.html still writes unencrypted auto-backups to public DOCUMENTS');
}

// 6. Validate JSON-LD block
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

// 7. Ensure inline JS compiles cleanly
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (!scripts.length) {
  errors.push('www/index.html missing inline <script>');
} else {
  scripts.forEach((s, idx) => {
    try { new vm.Script(s[1], { filename: `www/index.html#script${idx + 1}` }); }
    catch (e) { errors.push(`Inline script #${idx + 1} syntax error: ${e.message}`); }
  });
}

// 8. Ensure viewport does not block zoom & portions.js is loaded
if (/maximum-scale=1\.0|user-scalable=no/i.test(html)) {
  errors.push('Viewport meta tag still restricts pinch-to-zoom');
}
if (!html.includes('<script src="portions.js"></script>')) {
  errors.push('www/index.html does not load portions.js');
}

// 9. Validate version consistency across package.json, build.gradle, index.html, sw.js
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
const gMatch = gradle.match(/versionName\s+"([^"]+)"/);
if (!gMatch || gMatch[1] !== pkg.version) {
  errors.push(`Version mismatch: package.json=${pkg.version}, build.gradle=${gMatch ? gMatch[1] : 'missing'}`);
}
if (!html.includes(`"softwareVersion": "${pkg.version}"`)) {
  errors.push(`Version mismatch: JSON-LD softwareVersion does not match package.json=${pkg.version}`);
}
if (!html.includes(`Check Save v${pkg.version}`)) {
  errors.push(`Version mismatch: aboutDev text does not match package.json=${pkg.version}`);
}
if (!gradle.includes('targetSdkVersion rootProject.ext.targetSdkVersion')) {
  errors.push('android/app/build.gradle must explicitly set targetSdkVersion');
}

// 10. Validate PWA manifest & Service Worker assets + cache version match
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
      if (ic.purpose === 'any maskable') errors.push('manifest.webmanifest combines "any maskable" in a single icon entry');
    }
  } catch (e) { errors.push('Invalid manifest.webmanifest: ' + e.message); }
}
if (!fs.existsSync(swPath)) errors.push('Missing www/sw.js');
else {
  const swTxt = fs.readFileSync(swPath, 'utf8');
  try { new vm.Script(swTxt, { filename: 'www/sw.js' }); }
  catch (e) { errors.push('www/sw.js syntax error: ' + e.message); }
  const cacheMatch = swTxt.match(/const CACHE_NAME = '([^']+)';/);
  if (!cacheMatch || cacheMatch[1] !== `check-save-v${pkg.version}`) {
    errors.push(`www/sw.js CACHE_NAME mismatch: expected check-save-v${pkg.version}, got ${cacheMatch ? cacheMatch[1] : 'missing'}`);
  }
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

// 11. Ensure CI workflow signs only on release tags
const ciPath = path.join(root, '.github/workflows/build-apk.yml');
if (fs.existsSync(ciPath)) {
  const ciTxt = fs.readFileSync(ciPath, 'utf8');
  const signIdx = ciTxt.indexOf('id: signing');
  if (signIdx !== -1) {
    const block = ciTxt.slice(signIdx, signIdx + 200);
    if (!block.includes("startsWith(github.ref, 'refs/tags/v')")) {
      errors.push('build-apk.yml signing step must be restricted to v* release tags');
    }
  }
}

if (errors.length) {
  console.error('Static check FAILED:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log(`Static check PASSED (v${pkg.version}, JSON-LD OK, SW cache OK, CSP-ready checks OK, offline manifest OK)`);
