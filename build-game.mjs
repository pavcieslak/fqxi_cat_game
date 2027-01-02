// Builds the game's upload package from the game files and site.config.json.
//   deploy/fqxi_web/       the game, ready to upload (index.html at its top)
//   deploy/fqxi_web.zip    the same files as one zip
//
// The working folder uses absolute paths (/fqxi/...) for serve.py. The package rewrites them to
// relative paths, so the game runs from any folder on the server. Only files the game uses are copied.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { absolute, c, escapeHtml, ogImageType, read, stop, xHandle } from './config.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const at = (...parts) => path.join(root, ...parts);
const OUT = at('deploy/fqxi_web');
const ZIP = at('deploy/fqxi_web.zip');

// "/fqxi/x" becomes prefix + "x". JS and HTML resolve against the page, CSS against its own folder.
const FILES = {
  'index.html': '', 'app.js': '', 'level-access.js': '', 'timer-tick.js': '', 'physics-hud.js': '', 'physics-hud.css': '',
  'tooltip-unifier.js': '', 'index.css': '', 'mobile-app.js': '', 'manifest.webmanifest': '', 'touch-controls.js': '',
  'intro-screen.css': '', 'sfx.js': '',
  'perf/baked-shadows.js': '', 'popups/end-popup.js': '', 'popups/end-popup.html': '',
  'popups/end-popup.css': '../', 'styles/game-scene.css': '../', 'styles/tailwind.css': '../',
};
// Asset files the game loads are found by scanning the code; these are added on top.
const EXTRA_ASSETS = ['assets/music/Timer Ticking Clock.wav'];
const WHOLE_FOLDERS = ['assets/static', 'assets/icons'];
const SKIP = /\.(psd|zip)$|- Copy/i;

const filesIn = (dir) => readdirSync(dir, { recursive: true })
  .map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(path.join(dir, f)).isFile()).sort();

// ---- 1. Values from the config ----
const settings = {
  shareUrl: c.game.shareUrl,
  winText: c.game.winText,
  loseText: c.game.loseText,
  splashIcons: c.game.splashIcons,
};
const gameConfig = '// Made by the build from site.config.json. Edit that file, not this one.\n' +
  `window.GAME_CONFIG = ${JSON.stringify(settings, null, 2)};\n`;
writeFileSync(at('game-config.js'), gameConfig);   // so serve.py uses the same settings

const tag = (attr, name, value) => value && `    <meta ${attr}="${name}" content="${escapeHtml(value)}">`;
const image = absolute(c.ogImage);
const shareTags = [
  tag('name', 'description', c.game.description),
  c.gameUrl && `    <link rel="canonical" href="${escapeHtml(c.gameUrl)}">`,
  tag('property', 'og:type', 'website'),
  tag('property', 'og:site_name', c.siteName),
  tag('property', 'og:locale', 'en_US'),
  tag('property', 'og:url', c.gameUrl),
  tag('property', 'og:title', c.seo.shareTitle),
  tag('property', 'og:description', c.seo.shareDescription),
  tag('property', 'og:image', image),
  tag('property', 'og:image:type', ogImageType),
  tag('property', 'og:image:width', '1200'),
  tag('property', 'og:image:height', '630'),
  tag('property', 'og:image:alt', c.seo.shareImageAlt),
  tag('name', 'twitter:card', 'summary_large_image'),
  tag('name', 'twitter:site', xHandle),
  tag('name', 'twitter:title', c.seo.shareTitle),
  tag('name', 'twitter:description', c.seo.shareDescription),
  tag('name', 'twitter:image', image),
  tag('name', 'twitter:image:alt', c.seo.shareImageAlt),
].filter(Boolean).join('\n');

function replaceOnce(text, pattern, value, what) {
  if (!pattern.test(text)) stop(`${what} was not found in the game files.`, [String(pattern)]);
  return text.replace(pattern, () => value);
}
const edits = {
  'index.html'(t) {
    t = replaceOnce(t, /<title>[^<]*<\/title>/, `<title>${escapeHtml(c.game.title)}</title>`, 'The page title');
    t = replaceOnce(t, /<meta name="apple-mobile-web-app-title"[^>]*>/,
      `<meta name="apple-mobile-web-app-title" content="${escapeHtml(c.siteName)}">`, 'The iPhone app name');
    return replaceOnce(t, /^.*BUILD: sharing tags.*$/m, shareTags, 'The sharing tags marker');
  },
  'manifest.webmanifest'(t) {
    return JSON.stringify({ ...JSON.parse(t), name: c.siteName, short_name: c.siteName, description: c.game.description }, null, 2) + '\n';
  },
};
// Old fixed links, used only until physics-hud.js sets the real ones
const oldLinks = (t) => t.replaceAll('https://maxwellscat.game', () => c.game.shareUrl)
  .replaceAll('Maxwell%27s%20Cat', () => encodeURIComponent(c.siteName).replaceAll("'", '%27'));

// ---- 2. Code and styles ----
// ?v=<build time> makes phones and browsers load the new version right after an upload
const time = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'medium' }).format(new Date());
const v = time.replace(/\D/g, '');
const stamp = '<div id="build-version" style="position:fixed;right:max(6px,env(safe-area-inset-right));' +
  'bottom:max(2px,env(safe-area-inset-bottom));z-index:9999;pointer-events:none;' +
  'font:500 9px/1.2 Poppins,sans-serif;color:#fff;opacity:.55;text-shadow:0 0 2px #000">' + `v ${time.slice(0, 16)}</div>`;

let code = '';
const output = { 'game-config.js': gameConfig };
for (const [name, prefix] of Object.entries(FILES)) {
  let t = read(at(name));
  code += t;
  if (edits[name]) t = edits[name](t);
  if (name === 'app.js' || name === 'popups/end-popup.html') t = oldLinks(t);
  t = t.replaceAll('/fqxi/', (match, i) => (/[\w.]/.test(t[i - 1] ?? '') ? match : prefix));   // leaves full web addresses alone
  if (name === 'index.html') {
    t = t.replace(/((?:src|href)="(?!https?:|data:)[^"?]+\.(?:js|css|webmanifest))"/g, `$1?v=${v}"`);
    t = replaceOnce(t, /<\/body>/, `${stamp}\n</body>`, 'The end of the page');
  }
  if (name === 'popups/end-popup.js') t = t.replace('end-popup.html"', `end-popup.html?v=${v}"`);
  if (name.endsWith('.css')) t = t.replace(/url\(([^)?"']+\.(?:png|jpe?g|svg|webp))\)/g, `url($1?v=${v})`);
  output[name] = t;
}

// ---- 3. Write the package ----
rmSync(OUT, { recursive: true, force: true });
const place = (name) => {
  mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true });
  return path.join(OUT, name);
};
for (const [name, t] of Object.entries(output)) writeFileSync(place(name), t);

const assets = new Set([...code.matchAll(/\/fqxi\/(assets\/[^"'`)]+?\.(?:png|jpe?g|svg|gif|webp|mp3|wav|ogg))/g)].map((m) => m[1]));
for (const a of EXTRA_ASSETS) assets.add(a);
for (const dir of WHOLE_FOLDERS) for (const f of filesIn(at(dir))) assets.add(`${dir}/${f}`);
const missing = [];
for (const a of [...assets].sort()) {
  if (SKIP.test(a)) continue;
  if (existsSync(at(a))) copyFileSync(at(a), place(a));
  else missing.push(a);
}

// ---- 4. Zip (Node has no zip writer of its own) ----
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(buf) {
  let crc = 0xffffffff;
  for (const b of buf) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const [y, mo, d, h, mi, s] = time.split(/\D/).map(Number);
const names = filesIn(OUT);
const parts = [], index = [];
let offset = 0;
for (const name of names) {
  const data = readFileSync(path.join(OUT, name)), packed = deflateRawSync(data), file = Buffer.from(name);
  const head = Buffer.alloc(26);
  head.writeUInt16LE(20, 0);
  head.writeUInt16LE(0x0800, 2);   // names are UTF-8
  head.writeUInt16LE(8, 4);
  head.writeUInt16LE((h << 11) | (mi << 5) | (s >> 1), 6);
  head.writeUInt16LE(((y - 1980) << 9) | (mo << 5) | d, 8);
  head.writeUInt32LE(crc32(data), 10);
  head.writeUInt32LE(packed.length, 14);
  head.writeUInt32LE(data.length, 18);
  head.writeUInt16LE(file.length, 22);
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(offset, 10);
  const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, file, packed]);
  index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, file]));
  parts.push(local);
  offset += local.length;
}
const directory = Buffer.concat(index), end = Buffer.alloc(22);
end.write('PK\x05\x06', 0, 'latin1');
end.writeUInt16LE(names.length, 8);
end.writeUInt16LE(names.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);
writeFileSync(ZIP, Buffer.concat([...parts, directory, end]));

if (missing.length) console.warn(`  Warning: the game refers to files that don't exist: ${missing.join(', ')}`);
console.log(`Game build ready in deploy/fqxi_web/ (v ${time.slice(0, 16)}, ${names.length} files)`);
