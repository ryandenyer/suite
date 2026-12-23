# Joint editing next to an open window

Lets another program, such as an MCP server, change a project while it is open in a browser window. Normally the window holds the edit lock and everyone else is refused.

It is off by default. The user turns it on per project with the robot button in the project toolbar ("Allow editing along in this project"). The panel behind the button also lists the recent calls.

## What happens for each change

1. The program calls `begin`. The server asks the window, over its event stream, to pause.
2. The window saves open entries, blocks input and answers. Keys pressed during the pause are ignored. It says no while a dialog is open or if an entry cannot be saved.
3. The program sends its normal API requests with the header `X-OpenKNX-Companion: <run>`. They count as requests of the window, so the edit lock and the undo list stay with it.
4. The program calls `end`. The window refreshes itself as after an undo.

## API

All paths are below `/api/projects/:prj/companion`. The program sends its own window id in `X-OpenKNX-Window`.

| Request | Purpose |
|---|---|
| `GET /` | `on`, `open`, `mine`; with `?run=` also whether that run is still active |
| `PUT /` | `{on}`: turn on or off; only from the window that holds the project |
| `POST /begin` | `{label}`: pause the window; returns `{run}` |
| `POST /end` | `{run}`: finish |
| `POST /selection` | What is selected in the window |
| `POST /navigate` | `{target}`: show something in the window |
| `GET /activity`, `POST /activity` | Read (`?limit=`, at most 500) or add entries of the activity list |
| `POST /answer` | Used by the window for its answers |

Refusals have status 409 and a `code`:

| Code | Meaning |
|---|---|
| `companionOff` | Not turned on in the window |
| `companionBusy` | Another change did not finish within 15 seconds |
| `companionSilent` | The window did not answer within 12 seconds |
| `companionRefused` | The window does not allow a change now (`reason`) |
| `companionEnded` | The run is over; nothing was changed by this request |

## Limits

- A run ends by itself after 30 seconds without requests.
- The header has no effect for the edit session, closing, locking, unlocking, passwords, snapshots, upgrades and deleting the project. These need the window closed.
- The activity list is kept in memory until the Suite restarts.
- There is no separate permission: whoever can sign in to the Suite can use an enabled project. Use a password.

## Code and tests

Server: `src/editor/server/routes/companion.js`. Window: `src/shared/ui/companion.js`.

    node --test addons/test/companion-server.test.mjs
