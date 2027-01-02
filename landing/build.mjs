// Builds the landing page into landing/dist/ from ../site.config.json and src/templates/.
//   npm run build        preview: warns about empty fields
//   npm run build:prod   strict: stops if a required field is empty or a leftover is found
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEO_FIELDS, SOCIAL, absolute, c, escapeHtml, genres, ogImageType, prod, read, siteUrl, stop, xHandle } from '../config.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const at = (...parts) => path.join(root, ...parts);

// ---- 1. Read the templates ----
const templates = Object.fromEntries(readdirSync(at('src/templates')).map((name) => [name, read(at('src/templates', name))]));

// ---- 2. Work out every value the templates use ----
const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: c.siteName,
  description: c.seo.gameDescription,
  url: siteUrl,
  image: absolute(c.ogImage),
  ...(genres.length && { genre: genres }),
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
  xHandle,
  contactHref: `mailto:${c.contactEmail}`,
  legalUrl: absolute('legal.html'),
  sitemapUrl: absolute('sitemap.xml'),
  ogImageUrl: absolute(c.ogImage),
  ogImageType,
  hasSocial: SOCIAL.some((key) => c.social[key]) ? 'yes' : '',
  // "<" is escaped so that no value can close the script tag early
  jsonLd: JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c').replace(/^/gm, '  '),
};
for (const key of SOCIAL) values[`social.${key}`] = c.social[key];
for (const key of SEO_FIELDS) values[`seo.${key}`] = c.seo[key];

// ---- 3. Fill in the templates ----
// {{name}} = escaped value, {{{name}}} = value as it is, {{#name}}...{{/name}} = kept only if name is not empty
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
  stop('Tailwind is not installed.', ['Run "npm install" once in the main project folder, then build again.']);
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
for (const l of leftovers) console.warn(`  Warning: leftover in ${l}`);
console.log(`\n${prod ? 'Production' : 'Preview'} build\nLanding page ready in landing/dist/ for ${siteUrl}`);
