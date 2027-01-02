// Reads and checks site.config.json. Used by both landing/build.mjs and build-game.mjs.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
export const read = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
export const prod = process.argv.includes('--prod');

const REQUIRED = ['siteUrl', 'gameUrl', 'contactEmail', 'ownerName'];
const TEXT_FIELDS = ['siteName', ...REQUIRED, 'copyrightName', 'legalLastUpdated', 'ogImage', 'xHandle'];
export const SEO_FIELDS = ['title', 'description', 'shareTitle', 'shareDescription', 'shareImageAlt', 'gameDescription'];
const GAME_FIELDS = ['title', 'description', 'shareUrl', 'winText', 'loseText'];
export const SOCIAL = ['discord', 'x', 'youtube', 'github'];      // icons in the landing page footer
const SPLASH = ['x', 'facebook', 'linkedin'];                     // icons on the game's win and lose screens
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

export function stop(title, problems) {
  console.error(`\nBUILD FAILED: ${title}`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error('');
  process.exit(1);
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => s.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

let config;
try {
  config = JSON.parse(read(path.join(root, 'site.config.json')));
} catch (e) {
  stop('site.config.json could not be read.', [e.message]);
}

const errors = [];
const warnings = [];
export const c = { social: {}, seo: {}, game: { splashIcons: {} } };

function text(value, label) {
  if (value !== undefined && typeof value !== 'string') errors.push(`${label} must be text in quotes.`);
  return String(value ?? '').trim();
}
// {{siteName}} is replaced here. Any other placeholder must be listed in "allowed".
function withName(value, label, allowed = []) {
  const out = text(value, label).replaceAll('{{siteName}}', () => c.siteName);
  const rest = allowed.reduce((s, name) => s.replaceAll(`{{${name}}}`, ''), out);
  const names = ['siteName', ...allowed].map((n) => `{{${n}}}`).join(', ');
  if (/\{\{|\}\}/.test(rest)) errors.push(`${label} can only use ${names}.`);
  return out;
}
function unknown(section, known, prefix) {
  for (const key of Object.keys(section ?? {})) {
    if (!known.includes(key)) warnings.push(`"${prefix}${key}" is not a known field and was ignored.`);
  }
}
function checkUrl(label, value) {
  try {
    if (/^https?:$/.test(new URL(value).protocol)) return;
  } catch { /* reported below */ }
  errors.push(`${label} must be a full address starting with https:// (it is "${value}").`);
}

for (const key of TEXT_FIELDS) c[key] = text(config[key], key);
for (const key of SOCIAL) c.social[key] = text(config.social?.[key], `social.${key}`);
for (const key of SEO_FIELDS) c.seo[key] = withName(config.seo?.[key], `seo.${key}`);
for (const key of GAME_FIELDS) {
  c.game[key] = withName(config.game?.[key], `game.${key}`, key === 'winText' ? ['score', 'stars', 'level'] : []);
}
for (const key of SPLASH) c.game.splashIcons[key] = text(config.game?.splashIcons?.[key], `game.splashIcons.${key}`);

for (const key of ['title', 'description']) if (!c.seo[key]) errors.push(`seo.${key} is empty.`);
c.seo.shareTitle ||= c.seo.title;
c.seo.shareDescription ||= c.seo.description;
c.seo.shareImageAlt ||= c.siteName;
c.seo.gameDescription ||= c.seo.description;
c.game.title ||= c.siteName;
c.game.description ||= c.seo.gameDescription;
c.game.winText ||= c.seo.shareDescription;
c.game.loseText ||= c.seo.shareDescription;

const genreList = config.seo?.genres ?? [];
if (!Array.isArray(genreList) || genreList.some((g) => typeof g !== 'string' || !g.trim())) {
  errors.push('seo.genres must be a list of texts, e.g. ["Puzzle", "Physics"].');
}
export const genres = Array.isArray(genreList) ? genreList.map((g) => String(g).trim()) : [];

unknown(config, [...TEXT_FIELDS, 'seo', 'social', 'game'], '');
unknown(config.seo, [...SEO_FIELDS, 'genres'], 'seo.');
unknown(config.social, SOCIAL, 'social.');
unknown(config.game, [...GAME_FIELDS, 'splashIcons'], 'game.');
unknown(config.game?.splashIcons, SPLASH, 'game.splashIcons.');

for (const key of ['siteUrl', 'gameUrl']) if (c[key]) checkUrl(key, c[key]);
for (const key of SOCIAL) if (c.social[key]) checkUrl(`social.${key}`, c.social[key]);
if (c.game.shareUrl) checkUrl('game.shareUrl', c.game.shareUrl);
for (const key of SPLASH) {
  const value = c.game.splashIcons[key];
  if (value && value !== 'share') checkUrl(`game.splashIcons.${key}, if it isn't "share",`, value);
}

if (!c.siteName) errors.push('siteName is empty.');
if (c.contactEmail && !/^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/.test(c.contactEmail)) {
  errors.push(`contactEmail is not a valid email address (it is "${c.contactEmail}").`);
}

c.ogImage = (c.ogImage || 'assets/og-image.jpg').replace(/^\.?\//, '');
export const ogImageType = IMAGE_TYPES[path.extname(c.ogImage).toLowerCase()];
if (!c.ogImage.startsWith('assets/') || c.ogImage.includes('..') || !existsSync(path.join(root, 'landing', c.ogImage))) {
  errors.push(`ogImage must be a file inside landing/assets/ (looked for "${c.ogImage}").`);
} else if (!ogImageType) {
  errors.push('ogImage must be a .jpg, .png or .webp file.');
}

const empty = REQUIRED.filter((key) => !c[key]);
if (prod) errors.push(...empty.map((key) => `${key} is empty.`));
if (errors.length) stop('please fix these in site.config.json.', errors);

warnings.push(...empty.map((key) => `${key} is empty (needed before launch).`));
if (!c.legalLastUpdated) warnings.push('legalLastUpdated is empty, so the date is left out.');
if (!c.copyrightName) warnings.push('copyrightName is empty, so siteName is used.');
const noLink = SOCIAL.filter((key) => !c.social[key]);
if (noLink.length) warnings.push(`No link for: ${noLink.join(', ')}. Those footer icons are hidden.`);
for (const w of warnings) console.warn(`  Warning: ${w}`);

// Full addresses, always ending with "/"
function folder(value) {
  const url = new URL(value || 'http://localhost/');
  url.search = url.hash = '';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}
export const siteUrl = folder(c.siteUrl);
export const absolute = (file) => new URL(file, siteUrl).href;
export const xHandle = c.xHandle && `@${c.xHandle.replace(/^@/, '')}`;
c.game.shareUrl ||= siteUrl;
