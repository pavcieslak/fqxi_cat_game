// Builds the finished site into dist/ from site.config.json and src/templates/.
//   npm run build        preview: warns about empty fields
//   npm run build:prod   strict: stops if a required field is empty or a leftover is found
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const at = (...parts) => path.join(root, ...parts);
const read = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const prod = process.argv.includes('--prod');

const REQUIRED = ['siteUrl', 'gameUrl', 'contactEmail', 'ownerName'];
const TEXT_FIELDS = ['siteName', ...REQUIRED, 'copyrightName', 'legalLastUpdated', 'ogImage', 'xHandle'];
const SEO_FIELDS = ['title', 'description', 'shareTitle', 'shareDescription', 'shareImageAlt', 'gameDescription'];
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

function stop(title, problems) {
  console.error(`\nBUILD FAILED: ${title}`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('');
  process.exit(1);
}

// ---- 1. Read and check the config ----
let config;
try {
  config = JSON.parse(read(at('site.config.json')));
} catch (e) {
  stop('site.config.json could not be read.', [e.message]);
}

const templates = Object.fromEntries(
  readdirSync(at('src/templates')).map((name) => [name, read(at('src/templates', name)).replace(/\r\n/g, '\n')])
);
const icons = [...new Set([...Object.values(templates).join('').matchAll(/\{\{#social\.(\w+)\}\}/g)].map((m) => m[1]))];

const errors = [];
const warnings = [];
const c = { social: {}, seo: {} };

for (const key of TEXT_FIELDS) {
  const value = config[key] ?? '';
  if (typeof value !== 'string') errors.push(`${key} must be text in quotes.`);
  c[key] = String(value).trim();
}
for (const key of icons) {
  const value = config.social?.[key] ?? '';
  if (typeof value !== 'string') errors.push(`social.${key} must be text in quotes.`);
  c.social[key] = String(value).trim();
}
for (const key of SEO_FIELDS) {
  const value = config.seo?.[key] ?? '';
  if (typeof value !== 'string') errors.push(`seo.${key} must be text in quotes.`);
  // {{siteName}} is the only placeholder allowed in these texts
  c.seo[key] = String(value).trim().replaceAll('{{siteName}}', () => c.siteName);
  if (/\{\{|\}\}/.test(c.seo[key])) errors.push(`seo.${key} can only use the placeholder {{siteName}}.`);
}
for (const key of ['title', 'description']) if (!c.seo[key]) errors.push(`seo.${key} is empty.`);
c.seo.shareTitle ||= c.seo.title;
c.seo.shareDescription ||= c.seo.description;
c.seo.shareImageAlt ||= c.siteName;
c.seo.gameDescription ||= c.seo.description;
const genres = config.seo?.genres ?? [];
if (!Array.isArray(genres) || genres.some((g) => typeof g !== 'string' || !g.trim())) {
  errors.push('seo.genres must be a list of texts, e.g. ["Puzzle", "Physics"].');
}
for (const key of Object.keys(config.seo ?? {})) {
  if (key !== 'genres' && !SEO_FIELDS.includes(key)) warnings.push(`"seo.${key}" is not a known field and was ignored.`);
}
for (const key of Object.keys(config)) {
  if (!['social', 'seo'].includes(key) && !TEXT_FIELDS.includes(key)) warnings.push(`"${key}" is not a known field and was ignored.`);
}
for (const key of Object.keys(config.social ?? {})) {
  if (!icons.includes(key)) warnings.push(`social.${key} has no icon in the footer and was ignored.`);
}

function checkUrl(key, value) {
  try {
    if (/^https?:$/.test(new URL(value).protocol)) return;
  } catch { /* reported below */ }
  errors.push(`${key} must be a full address starting with https:// (it is "${value}").`);
}
for (const key of ['siteUrl', 'gameUrl']) if (c[key]) checkUrl(key, c[key]);
for (const key of icons) if (c.social[key]) checkUrl(`social.${key}`, c.social[key]);

if (!c.siteName) errors.push('siteName is empty.');
if (c.contactEmail && !/^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/.test(c.contactEmail)) {
  errors.push(`contactEmail is not a valid email address (it is "${c.contactEmail}").`);
}

c.ogImage = (c.ogImage || 'assets/og-image.jpg').replace(/^\.?\//, '');
const ogImageType = IMAGE_TYPES[path.extname(c.ogImage).toLowerCase()];
if (!c.ogImage.startsWith('assets/') || c.ogImage.includes('..') || !existsSync(at(c.ogImage))) {
  errors.push(`ogImage must be a file inside assets/ (looked for "${c.ogImage}").`);
} else if (!ogImageType) {
  errors.push('ogImage must be a .jpg, .png or .webp file.');
}

const empty = REQUIRED.filter((key) => !c[key]);
if (prod) errors.push(...empty.map((key) => `${key} is empty.`));
if (errors.length) stop('please fix these in site.config.json.', errors);

warnings.push(...empty.map((key) => `${key} is empty (needed before launch).`));
if (!c.legalLastUpdated) warnings.push('legalLastUpdated is empty, so the date is left out.');
if (!c.copyrightName) warnings.push('copyrightName is empty, so siteName is used.');
const noLink = icons.filter((key) => !c.social[key]);
if (noLink.length) warnings.push(`No link for: ${noLink.join(', ')}. Those footer icons are hidden.`);

// ---- 2. Work out every value the templates use ----
const base = new URL(c.siteUrl || 'http://localhost/');
base.search = base.hash = '';
if (!base.pathname.endsWith('/')) base.pathname += '/';
const siteUrl = base.href;
const absolute = (file) => new URL(file, siteUrl).href;

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: c.siteName,
  description: c.seo.gameDescription,
  url: siteUrl,
  image: absolute(c.ogImage),
  ...(genres.length && { genre: genres.map((g) => g.trim()) }),
  gamePlatform: 'Web browser',
  applicationCategory: 'Game',
  operatingSystem: 'Any',
  playMode: 'SinglePlayer',
  inLanguage: 'en',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
  ...(c.ownerName && { publisher: { '@type': 'Organization', name: c.ownerName } }),
};

const values = {
  ...c,
  siteUrl,
  gameUrl: c.gameUrl || '#',
  copyrightName: c.copyrightName || c.siteName,
  xHandle: c.xHandle && `@${c.xHandle.replace(/^@/, '')}`,
  contactHref: `mailto:${c.contactEmail}`,
  legalUrl: absolute('legal.html'),
  sitemapUrl: absolute('sitemap.xml'),
  ogImageUrl: absolute(c.ogImage),
  ogImageType,
  hasSocial: icons.some((key) => c.social[key]) ? 'yes' : '',
  // "<" is escaped so that no value can close the script tag early
  jsonLd: JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c').replace(/^/gm, '  '),
};
for (const key of icons) values[`social.${key}`] = c.social[key];
for (const key of SEO_FIELDS) values[`seo.${key}`] = c.seo[key];

// ---- 3. Fill in the templates ----
// {{name}} = escaped value, {{{name}}} = value as it is, {{#name}}...{{/name}} = kept only if name is not empty
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s) => s.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

function render(name, text) {
  const get = (key) => {
    if (typeof values[key] !== 'string') stop(`unknown placeholder in src/templates/${name}.`, [key]);
    return values[key];
  };
  const escape = name.endsWith('.txt') ? (s) => s : escapeHtml;
  let out = text.replace(/^[ \t]*(\{\{[#/][\w.]+\}\})[ \t]*\n/gm, '$1');
  for (let before; before !== out; ) {
    before = out;
    out = out.replace(/\{\{#([\w.]+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, key, inner) => (get(key) ? inner : ''));
  }
  if (/\{\{[#/]/.test(out)) stop(`a {{#...}} block is not closed in src/templates/${name}.`, [out.match(/\{\{[#/][^}]*\}\}/)[0]]);
  return out.replace(/\{\{\{([\w.]+)\}\}\}|\{\{([\w.]+)\}\}/g, (_, raw, key) => (raw ? get(raw) : escape(get(key))));
}
const pages = Object.fromEntries(Object.entries(templates).map(([name, text]) => [name, render(name, text)]));

// ---- 4. Compile the styles and write dist/ ----
let tailwind;
try {
  tailwind = createRequire(import.meta.url).resolve('tailwindcss/lib/cli.js');
} catch {
  stop('Tailwind is not installed.', ['Run "npm install" once in this folder, then build again.']);
}
try {
  execFileSync(
    process.execPath,
    [tailwind, '-c', 'src/tailwind.config.cjs', '-i', 'src/input.css', '-o', 'css/style.css', '--minify'],
    { cwd: root, stdio: 'pipe' }
  );
} catch (e) {
  stop('the styles did not compile.', [String(e.stderr || e.message).trim()]);
}

const dist = at('dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const folder of ['assets', 'js', 'css']) cpSync(at(folder), path.join(dist, folder), { recursive: true });
for (const [name, text] of Object.entries(pages)) writeFileSync(path.join(dist, name), text);

// ---- 5. Look for leftovers in the finished files ----
const LEFTOVERS = [
  ['YOUR-DOMAIN', /YOUR-DOMAIN/],
  ['[OWNER', /\[OWNER/],
  ['[CONTACT', /\[CONTACT/],
  ['href="#" (a link that goes nowhere)', /href\s*=\s*(["'])#\1/],
];
const leftovers = [];
for (const file of readdirSync(dist, { recursive: true })) {
  if (!/\.(html|txt|xml|js|css|svg)$/.test(file)) continue;
  const text = read(path.join(dist, file));
  for (const [label, pattern] of LEFTOVERS) if (pattern.test(text)) leftovers.push(`dist/${file}: ${label}`);
}
if (prod && leftovers.length) stop('dist/ still contains placeholders. Do not upload it.', leftovers);
warnings.push(...leftovers.map((l) => `Leftover in ${l}`));

for (const w of warnings) console.warn(`  Warning: ${w}`);
console.log(`\n${prod ? 'Production' : 'Preview'} build ready in dist/ for ${siteUrl}`);
