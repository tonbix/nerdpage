# nerdpage

Lightweight retro-style, Tridactyl-oriented browser startpage built with Svelte 5 and Vite.

## Development

```bash
npm run dev
```

Run tests and build for production (`dist/`):

```bash
npm test
npm run build
npm run preview
```

## Docker

```bash
docker compose up -d --build
```

Then open `http://localhost:2007`.

To override default `settings.json` without rebuilding the image, mount a local file into `/usr/share/nginx/html/data/settings.json:ro`.

## Configuration

- **Site settings**: edit `public/data/settings.json` (`username`, `location`, `dynamicTitleFrames`, `searchEngine`) or open the in-app `[ settings ]` modal (`s` shortcut), which persists overrides to `localStorage` (`nerdpage-settings`). `searchEngine` supports both prefix URLs (`https://duckduckgo.com/?q=`) and `%s` templates (`https://kagi.com/search?q=%s`).
- **Bookmarks**: stored in browser `localStorage` under `nerdpage-bookmarks`, managed interactively via `[ edit ]` / `[ discard ]` mode or via `[ export ]`, `[ import ]`, and `[ reset ]` in the footer.

## Features

- Retro terminal-style UI with layout-independent keyboard shortcuts (`/` search, `Shift+Enter` force web search, `e` edit mode, `s` settings, `Escape` close/exit)
- Interactive category & bookmark management (add, edit, confirm-delete, drag-and-drop and keyboard/button reorder, accessible NSFW spoiler toggle)
- Export / import / reset JSON configuration with validation feedback and cross-tab sync
- Live date/time, dynamic time-of-day greeting, and cached Open-Meteo weather widget
