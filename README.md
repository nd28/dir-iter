# dir-iter

Keyboard-first Bun tool to walk, inspect, and clean up directories across your filesystem.

A local server + dense HTML UI that iterates through every directory matching a name (default `node_modules`) under `$HOME`. Hit each one with `n` to advance, `s` to run `du -sh`, `k` to skip, `d` to delete (two-phase confirm). `!` drops into a shell mode for ad-hoc commands.

## Install & run

```sh
bun install
bun start
```

Then open <http://localhost:3000>. Press `?` in-app for the full keymap.

## Keymap

| key | action |
|---|---|
| `n` / `→` / `␣` | next hit |
| `s` | `du -sh` on current |
| `k` | skip + auto-advance |
| `d` | delete (press again to confirm) |
| `Esc` | cancel pending / clear shell input |
| `i` | focus search-name input |
| `!` | shell mode |
| `?` | toggle help |

## Architecture

- Single `POST /action` endpoint accepts `{type, ...}` for all client commands.
- Single `GET /events` SSE stream pushes all server state.
- In-memory `visited` tracking; persisted `skipped` set in `skipped.json`.
- Zero runtime dependencies. Single Bun file for the server, single HTML file for the UI.

## License

MIT — see [LICENSE](./LICENSE).
