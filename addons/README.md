# Suite add-ons

An add-on adds one tab to matching devices in the Editor, like the built-in extensions, but is installed from a `.suiteapp` file instead of being compiled in.

Start the Suite with `OPENKNX_ADDONS=1`, then install the file under **Settings → Extensions → Install Add-on**. An add-on is stored in `editor/addons/` of the data folder and stays there across updates.

**Security:** an add-on runs in the Editor of every user with the full rights of the Editor, including writing to KNX devices. It is not signed or sandboxed. The Suite has no separate administrator account: once the switch is on, anyone who can open the Editor can install add-ons. Use a password.

## Format

A `.suiteapp` file is a zip with:

- `addon.json`: `api` (currently `1`), `id`, `name`, `version`, `maker`, `makerName` (optional), `devices` (`application` = start of the application id, `text`), `tab` (`title`, `icon`)
- `addon.js`: a CommonJS script that exports `mount(host, context)`, the same function a built-in extension returns from `load()`

`hasContent` and `reveal` of built-in extensions are not supported. An add-on cannot replace a built-in extension with the same `id`.

## Build

    node scripts/editor/pack-addon.mjs addons/schneider-dali-gateway

The folder needs `addon.json` and `index.js`; the result is written to `build/addons/`.

## Tests

    node --test "addons/**/*.test.mjs"
