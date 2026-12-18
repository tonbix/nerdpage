# nerdpage

Lightweight retro-style, Tridactyl-oriented browser startpage built with Svelte 5 and Vite.

## Run

Docker:

```bash
docker compose up -d --build
```

Open `http://localhost:2007`.

Local dev:

```bash
npm run dev
npm test
npm run build
```

## Shortcuts

- `/` — focus search (`Shift+Enter` forces web search)
- `e` — toggle edit mode (`Alt+Up` / `Alt+Down` reorders categories)
- `s` — open settings
- `Escape` — close modal / blur / exit edit mode

## Storage & Config

All configuration lives in browser `localStorage`:

- `nerdpage-settings` — `{ username, location, dynamicTitleFrames, searchEngine }` (supports prefix URLs and `%s` templates)
- `nerdpage-bookmarks` — `{ [category]: { hue, nsfw, bookmarks: [{ name, url }] } }`

Footer `[ export ]` / `[ import ]` transfers the full `{ settings, bookmarks }` JSON (legacy bookmarks-only JSON is also accepted on import).
