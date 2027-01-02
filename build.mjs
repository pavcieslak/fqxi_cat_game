// Builds the landing page and the game from site.config.json.
//   npm run build        preview: warns about empty fields
//   npm run build:prod   strict: stops if a required field is empty
await import('./landing/build.mjs');
await import('./build-game.mjs');
