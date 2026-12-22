# Muse Accounts (prototype)

Use multiple Muse accounts at once. Each account is a tab with its own
isolated sign-in session, styled like a dark Chrome tab bar. View one
account at a time, or two side by side in split view.

![Muse Accounts in split view](docs/screenshot.png)

## Download (Windows)

Grab the latest installer or portable `.exe` from the
[Releases](../../releases) page. The app is not code-signed yet, so
Windows SmartScreen may warn on first launch: click **More info**, then
**Run anyway**.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
cd muse-accounts-app
npm install
npm start
```

## Build an installer

```bash
npm run dist:win     # Windows .exe installer
npm run dist:mac     # macOS .dmg
npm run dist:linux   # Linux AppImage + .deb
```

Installers land in `dist/`. Build each one on its own operating system
(macOS builds in particular must be made on a Mac).

## Adding accounts

1. Click the **+** button in the tab bar (or press **Ctrl+T**).
2. Give the account a name, like "Work", and pick a tab colour.
3. Click **Create tab**. A new tab opens at muse.ai.
4. Sign in to that Muse account inside the tab, exactly as you would in
   a browser, including any verification code.

That's it. The account stays signed in, separately from every other tab,
even after you close and reopen the app. Repeat for as many accounts as
you like.

- **Switch accounts:** click a tab, or press **Ctrl+1**, **Ctrl+2**, …
- **Split view:** click **Split view** in the toolbar (or **Ctrl+Shift+S**)
  to see two accounts side by side. Drag the divider to resize. Clicking
  another tab swaps it into the right pane.
- **Rename / recolour:** double-click a tab.
- **Remove an account:** click the **×** on its tab. This wipes that
  account's saved session from this computer. The Muse account itself is
  not deleted; add it again any time and sign back in.

## Themes

Click **🎨 Theme** in the toolbar:

- **Dark (Chrome)** — the default, matching the reference screenshot
- **Light**
- **Midnight** — deep blue
- **Forest** — dark green
- **Match system** — follows your OS light/dark setting

Your theme, accounts, and layout are remembered between launches.

## Changelog

- **v0.1.5** — Removed the profile/Live bar above each pane; keyboard shortcuts (Ctrl+T, Ctrl+1–9, Ctrl+Tab, Ctrl+Shift+S, Ctrl+R) now work while an account tab has focus.

- **v0.1.3** — Connector sign-in popups (GitHub, Gmail, etc.) open inside the app; version label in the toolbar.
- **v0.1.1** — Fixed sign-in popups: Google/Facebook/Apple login windows
  now open inside the app, pinned to the same account tab's session,
  instead of escaping to your normal browser (where the login would
  complete but the tab would stay signed out). The tab also no longer
  advertises Electron in its user-agent, which Google sign-in rejects.
- **v0.1.0** — First prototype: Chrome-style tabs, split view, themes.

## How it works / safety notes

- Built with Electron. Each account tab is a webview running in its own
  persistent session partition (`persist:account-<id>`), so cookies and
  storage never mix between accounts.
- The app never sees, asks for, or stores your passwords. You sign in on
  muse.ai itself, inside the tab.
- There is no official Muse API for this, so the app wraps the muse.ai
  website. If Meta changes the sign-in flow, a tab may need a reload or
  the app may need an update.
- Links to sites other than Muse and sign-in providers open in your
  normal browser.
- This is an unofficial prototype, not affiliated with Meta. Check
  Meta's terms before distributing it publicly.
