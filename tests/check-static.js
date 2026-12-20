const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const coreTxt = fs.readFileSync(path.join(root, 'www/core.js'), 'utf8');
const errors = [];

// 1. Validate strict CSP & ZERO inline <script>/<style> in www/index.html
const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
if (!cspMatch) {
  errors.push('www/index.html missing Content-Security-Policy meta tag');
} else {
  const csp = cspMatch[1];
  if (!csp.includes("script-src 'self'")) errors.push("CSP must enforce script-src 'self'");
  if (!csp.includes("style-src 'self'") || csp.includes('unsafe-inline') || csp.includes('unsafe-eval')) {
    errors.push('CSP must enforce strict script-src/style-src without unsafe-inline/unsafe-eval');
  }
  if (!csp.includes("object-src 'none'")) errors.push("CSP must include object-src 'none'");
  if (!csp.includes("connect-src 'self'")) errors.push("CSP must include connect-src 'self'");
}
if (/<style\b[^>]*>/i.test(html)) errors.push('www/index.html still contains inline <style>');
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const attrs = m[1] || '';
  const body = (m[2] || '').trim();
  if (/type=["']application\/ld\+json["']/i.test(attrs)) continue;
  if (!/\bsrc=["'][^"']+["']/i.test(attrs) || body.length > 0) {
    errors.push(`www/index.html contains inline executable <script>: ${attrs}`);
  }
}

// 2. Validate ALL JS files compile cleanly, zero empty catch {}, no debug leak, no public DOCUMENTS write
const jsDirFiles = fs.existsSync(path.join(root, 'www/js'))
  ? fs.readdirSync(path.join(root, 'www/js')).filter(f => f.endsWith('.js')).sort().map(f => 'www/js/' + f)
  : [];
const allJs = ['www/database.js', 'www/portions.js', 'www/core.js', 'www/sw.js', ...jsDirFiles];
for (const rel of allJs) {
  const txt = fs.readFileSync(path.join(root, rel), 'utf8');
  try { new vm.Script(txt, { filename: rel }); }
  catch (e) { errors.push(`${rel} syntax error: ${e.message}`); }
  if (/window\.__CheckSaveDebug\s*=/.test(txt)) {
    errors.push(`${rel} exposes window.__CheckSaveDebug`);
  }
  if (/writeFile\([^)]*directory:\s*['"]DOCUMENTS['"]/.test(txt)) {
    errors.push(`${rel} writes unencrypted backup to public DOCUMENTS`);
  }
  if (/catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(txt)) {
    errors.push(`${rel} contains silent empty catch {}`);
  }
  if (rel !== 'www/database.js' && rel !== 'www/portions.js' && /\bstyle\s*=\s*["']/.test(txt)) {
    errors.push(`${rel} contains inline style="..." attribute`);
  }
  for (const m of txt.matchAll(/<img[^>]+src="([^"]*dataUrl[^"]*)"/g)) {
    if (!m[1].includes('safeImageUrl(')) {
      errors.push(`${rel} has unescaped dataUrl in <img src="${m[1]}">`);
    }
  }
}

// 3. Validate physical macro limits in core.js
if (!/const MAX_MACRO_PER_100G = 100;/.test(coreTxt)) errors.push('www/core.js MAX_MACRO_PER_100G must be 100');
if (!/const MAX_KCAL_PER_100G = 900;/.test(coreTxt)) errors.push('www/core.js MAX_KCAL_PER_100G must be 900');

// 4. Validate AndroidManifest offline & extraction rules
const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
if (/<uses-permission[^>]+android\.permission\.INTERNET/.test(manifest)) {
  errors.push('AndroidManifest.xml still declares android.permission.INTERNET');
}
if (!/android:allowBackup="false"/.test(manifest)) errors.push('AndroidManifest.xml must keep android:allowBackup="false"');
if (!/android:dataExtractionRules="@xml\/data_extraction_rules"/.test(manifest)) {
  errors.push('AndroidManifest.xml missing android:dataExtractionRules');
}
if (!fs.existsSync(path.join(root, 'android/app/src/main/res/xml/data_extraction_rules.xml'))) {
  errors.push('Missing android/app/src/main/res/xml/data_extraction_rules.xml');
}
for (const perm of ['android.permission.CAMERA', 'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.ACCESS_NETWORK_STATE', 'android.permission.RECORD_AUDIO', 'android.permission.ACCESS_FINE_LOCATION']) {
  if (manifest.includes(perm)) errors.push(`AndroidManifest.xml declares unnecessary permission: ${perm} (use Photo Picker)`);
}
const fpXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/xml/file_paths.xml'), 'utf8');
if (/<external-path\b[^>]*path=["']\.["']/.test(fpXml)) {
  errors.push('file_paths.xml exposes broad <external-path path=".">');
}
const mainAct = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/checksave/app/MainActivity.java'), 'utf8');
const idxE2E = mainAct.indexOf('EdgeToEdge.enable(this)');
const idxSuper = mainAct.indexOf('super.onCreate(savedInstanceState)');
if (idxE2E >= 0 && idxSuper >= 0 && idxE2E > idxSuper) {
  errors.push('MainActivity.java must call EdgeToEdge.enable(this) BEFORE super.onCreate(savedInstanceState)');
}

// 5. Validate JSON-LD block & viewport zoom
const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
if (!ldMatch) errors.push('www/index.html missing JSON-LD block');
else {
  try {
    const ld = JSON.parse(ldMatch[1]);
    const nodes = Array.isArray(ld['@graph']) ? ld['@graph'] : [ld];
    if (!nodes.find(n => n && n['@type'] === 'SoftwareApplication')) errors.push('JSON-LD missing SoftwareApplication node');
  } catch (e) { errors.push('Invalid JSON-LD: ' + e.message); }
}
if (/maximum-scale=1\.0|user-scalable=no/i.test(html)) errors.push('Viewport restricts pinch-to-zoom');

// 6. Validate version consistency across package.json, build.gradle, index.html, i18n.js, sw.js
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
const i18nTxt = fs.readFileSync(path.join(root, 'www/js/i18n.js'), 'utf8');
const gMatch = gradle.match(/versionName\s+"([^"]+)"/);
if (!gMatch || gMatch[1] !== pkg.version) errors.push(`Version mismatch build.gradle vs package.json=${pkg.version}`);
if (!gradle.includes('targetSdkVersion rootProject.ext.targetSdkVersion')) errors.push('build.gradle missing explicit targetSdkVersion');
if (!html.includes(`"softwareVersion": "${pkg.version}"`)) errors.push('JSON-LD softwareVersion mismatch');
if (!i18nTxt.includes(`Check Save v${pkg.version}`)) errors.push('i18n.js aboutDev version mismatch');

// 7. Validate PWA manifest & Service Worker covers EVERY <script src> and local <link rel="stylesheet">
const mf = JSON.parse(fs.readFileSync(path.join(root, 'www/manifest.webmanifest'), 'utf8'));
for (const ic of mf.icons || []) {
  const ip = path.join(root, 'www', ic.src.replace(/^\.\//, ''));
  if (!fs.existsSync(ip)) errors.push(`Missing manifest icon: ${ic.src}`);
  if (ic.purpose === 'any maskable') errors.push('manifest.webmanifest combines "any maskable"');
}
const swTxt = fs.readFileSync(path.join(root, 'www/sw.js'), 'utf8');
const cacheMatch = swTxt.match(/const CACHE_NAME = '([^']+)';/);
if (!cacheMatch || cacheMatch[1] !== `check-save-v${pkg.version}`) {
  errors.push(`sw.js CACHE_NAME mismatch: expected check-save-v${pkg.version}`);
}
const arrMatch = swTxt.match(/const ASSETS = \[([\s\S]*?)\];/);
const swAssets = new Set(arrMatch ? [...arrMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]) : []);
for (const it of swAssets) {
  if (it === './') continue;
  if (!fs.existsSync(path.join(root, 'www', it.replace(/^\.\//, '')))) errors.push(`sw.js missing file: ${it}`);
}
const referenced = [
  ...[...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => './' + m[1]),
  ...[...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)].map(m => './' + m[1])
];
for (const ref of referenced) {
  if (!swAssets.has(ref)) errors.push(`www/index.html asset not precached in sw.js: ${ref}`);
}

if (errors.length) {
  console.error('Static check FAILED:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log(`Static check PASSED (v${pkg.version}, strict CSP OK, ${allJs.length} modular JS files, 0 inline scripts/styles, 0 empty catches, SW precache OK)`);
