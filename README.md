# Cat Deamon: game and landing page

Every value that may change is in `site.config.json`. One command rebuilds the landing page and the game from it.

## How to update

1. Edit `site.config.json`.
2. The first time only, run `npm install` in this folder (needs [Node.js](https://nodejs.org) 18.17 or newer).
3. Run a build:
   - `npm run build` for a preview. It warns about empty fields.
   - `npm run build:prod` before launch. It stops if a required field is empty or a placeholder is left over.
4. Upload the results. Changes only go live once both are uploaded:
   - **Landing page:** the contents of `landing/dist/`, to the folder that `siteUrl` points to.
   - **Game:** the contents of `deploy/fqxi_web/` (or unpack `deploy/fqxi_web.zip`), to the folder that `gameUrl` points to.
     If the landing page is in a folder inside the game's folder, don't delete it.

If PowerShell says that running scripts is disabled, type `npm.cmd` instead of `npm`.

Don't edit `landing/dist/`, `deploy/`, `landing/css/style.css` or `game-config.js` by hand, because each build replaces them.

## Config fields

| Field | What it does |
| --- | --- |
| `siteName` | Name used in the game, page titles, sharing tags, image descriptions and the legal text. The logo is a picture and does not change. |
| `siteUrl` | **Required.** Full address of the landing page. It may include a subfolder, e.g. `https://example.com/catdeamon/`. |
| `gameUrl` | **Required.** Full address of the game, used by every Play button. |
| `contactEmail` | **Required.** Address for the footer Contact link and the legal page. If empty, both are hidden. |
| `ownerName` | **Required.** Person or company running the game, shown on the legal page and to search engines (as an organization). |
| `copyrightName` | Name after © in the footer. |
| `legalLastUpdated` | "Last updated" date on the legal page, written as it should appear. Change it when the legal text changes. |
| `ogImage` | Picture shown when the page is shared. A file in `landing/assets/`, 1200 x 630 pixels. The game uses it too. |
| `xHandle` | Optional X account, e.g. `@catdeamon`, added to the X sharing tags. |
| `seo.title` | **Always needed.** Page title in search results and the browser tab. About 60 characters fit. |
| `seo.description` | **Always needed.** Text under the title in search results. About 155 characters fit. |
| `seo.shareTitle`, `seo.shareDescription` | Title and text shown when the landing page or the game is shared (Open Graph and X). If empty, the two fields above are used. |
| `seo.shareImageAlt` | Describes the sharing picture for people who can't see it. Change it when `ogImage` changes. |
| `seo.gameDescription`, `seo.genres` | Game description and list of genres for search engines (structured data, not visible on the page). |
| `social.discord`, `social.x`, `social.youtube`, `social.github` | Full profile address for each footer icon. If empty, that icon is hidden. |
| `game.title`, `game.description` | The game's browser tab title, and its description for search engines and the phone app. |
| `game.shareUrl` | Page that the game's share buttons send people to. If empty, the landing page (`siteUrl`). |
| `game.winText`, `game.loseText` | Text the share buttons suggest after a win or a loss. `winText` can use `{{score}}`, `{{stars}}` and `{{level}}`. |
| `game.splashIcons.x`, `.facebook`, `.linkedin` | The icons on the win and lose screens. `"share"` shares the game, a full profile address opens that page, and empty hides the icon. |

"Required" fields may be empty in a preview, but `build:prod` will stop.

In the `seo` and `game` texts, `{{siteName}}` is replaced by the site name. The `seo` fields don't change the text visible on the page, or the title of the legal page. Those are in `landing/src/templates/`.

Keep the quotes and commas in the file as they are. JSON files can't contain comments, which is why the fields are explained here.

## Folders

- `landing/src/templates/`: the pages, `robots.txt` and `sitemap.xml`. Edit wording and layout here.
  `{{name}}` is replaced by a value. `{{#name}}...{{/name}}` is kept only if that value isn't empty.
- `landing/src/input.css`, `landing/src/tailwind.config.cjs`: styles.
- `landing/src/og-image.html`, `landing/src/step-2.html`: sources of two pictures. They are not part of the site.
- `landing/assets/`, `landing/js/`: copied to `landing/dist/` as they are.
- Everything else in the main folder is the game. To run it locally: `python serve.py`, then open http://localhost:3000/fqxi/.

## Good to know

- Search engines only read `robots.txt` at the top of a domain. If the site is in a subfolder, submit `sitemap.xml` in Google Search Console instead.
- After changing the sharing picture or text, use Facebook's Sharing Debugger to refresh old previews.
