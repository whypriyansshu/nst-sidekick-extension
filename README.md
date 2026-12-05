# NST Sidekick

A lightweight, student-built Chrome extension (Manifest V3) designed to improve everyday workflows at Newton School of Technology—starting with editor text-size controls and a draggable floating toolbar on Newton Playground.

- **Website & Interactive Demo:** [nst-sidekkickk.vercel.app](https://nst-sidekkickk.vercel.app/)
- **Installation Guide:** [nst-sidekkickk.vercel.app/#install](https://nst-sidekkickk.vercel.app/#install)
- **Website & ZIP Distribution Repo:** [whypriyansshu/nst-sidekkick](https://github.com/whypriyansshu/nst-sidekkick)

---

## Overview

This repository contains the **extracted Chrome extension source code** for NST Sidekick (`v0.1.0`), published separately from the static marketing website and interactive demo in [`whypriyansshu/nst-sidekkick`](https://github.com/whypriyansshu/nst-sidekkick).

---

## Current Functionality

### Implemented in Source (`v0.1.0`)

- **Editor Text Size (`12–36 px`, default `14 px`):** Increase, decrease, or reset the Newton Playground code editor font size in `1 px` steps without zooming the entire browser page.
- **Monaco Bridge + CSS Fallback:** `features/playground/monaco-bridge.js` runs in the page's JavaScript world and attempts native `editor.updateOptions({ fontSize, lineHeight })` + `editor.layout()` on the detected main Monaco editor, with a scoped CSS fallback in `features/playground/content.js`.
- **Draggable Floating Toolbar:** A Shadow DOM toolbar (`−`, `+`, `↻`) rendered on the Playground that can be dragged and repositioned (`pointerdown`) and toggled on or off from the popup.
- **Local Preference Persistence:** Saves `playgroundFontSize`, `playgroundToolbarEnabled`, `playgroundToolbarPosition`, and `showBadge` in `chrome.storage.local`.
- **Playground Detection & Toolbar Badge:** `background.js` sets an `N` badge when the active tab URL starts with `https://my.newtonschool.co/playground/code/`.
- **Optional Feedback Form:** In-popup feedback form that submits category, message, and optional reply email to a Google Apps Script endpoint.

### Runtime Verification Status

- **Not yet verified against a live session:** Live runtime testing against an authenticated `my.newtonschool.co` Newton Playground session has not been completed in this release pass, so whether `monaco-bridge.js` updates Monaco's internal layout natively or relies on the CSS fallback on the current portal build remains to be verified in Chrome.

---

## Installation

1. Download the extension ZIP from [nst-sidekkickk.vercel.app/#install](https://nst-sidekkickk.vercel.app/#install) or the [GitHub Releases](https://github.com/whypriyansshu/nst-sidekick-extension/releases) page.
2. Extract the ZIP archive.
3. Open `chrome://extensions` in Google Chrome.
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked**.
6. Select the extracted folder containing `manifest.json` (e.g., `NST SIDEKICK/`).
7. Open [Newton Playground](https://my.newtonschool.co/playgrounds) and click the NST Sidekick icon in Chrome's toolbar.

---

## How It Works

- **Popup (`popup/popup.html`, `popup/popup.js`, `popup/popup.css`):** Detects whether the active tab is a supported Newton Playground URL, displays current font size (`12–36 px`), toggles the floating toolbar, and provides the optional feedback form.
- **Background Service Worker (`background.js`):** Listens to tab activation/updates and `chrome.storage.onChanged` to show or clear the `N` badge on `https://my.newtonschool.co/playground/code/*`.
- **Content Script (`features/playground/content.js`):** Runs on `https://my.newtonschool.co/*`, identifies the main `.monaco-editor` instance, injects `monaco-bridge.js`, renders the Shadow DOM floating toolbar, and syncs changes with `chrome.storage.local`.
- **Monaco Bridge (`features/playground/monaco-bridge.js`):** Listens for `window.postMessage` requests from `content.js` and calls `editor.updateOptions` / `editor.layout` on the marked editor instance.
- **Chrome Storage (`chrome.storage.local`):** Persists `playgroundFontSize`, `playgroundToolbarEnabled`, and `playgroundToolbarPosition` across reloads.

---

## Permissions

| Permission / Host Access | Purpose |
| --- | --- |
| `activeTab` | Inspect the active tab URL when the popup opens. |
| `tabs` | Track tab activation and URL updates for the Playground toolbar badge. |
| `storage` | Save font size, floating toolbar toggle, toolbar position, and badge preferences locally in `chrome.storage.local`. |
| `https://my.newtonschool.co/*` & `https://my.newtonschool.co/playground/code/*` | Inject `content.js` and `monaco-bridge.js` on Newton School / Playground pages. |
| `https://script.google.com/*` & `https://script.googleusercontent.com/*` | Submit optional in-popup feedback to the Google Apps Script endpoint. |

---

## Privacy

- **Local preferences:** Font size, floating toolbar visibility, and toolbar coordinates are stored locally in `chrome.storage.local` on your device.
- **Feedback submissions:** Feedback is optional. When submitted, the extension sends your selected category, message, and (only if entered) your email address to the configured Google Apps Script endpoint (`https://script.google.com/macros/s/.../exec`).
- No analytics SDKs or advertising trackers are included in the extension source.

---

## Project Structure

```text
.
├── manifest.json
├── background.js
├── README.md
├── icons/
│   ├── sidekick-16.png
│   ├── sidekick-32.png
│   ├── sidekick-48.png
│   ├── sidekick-128.png
│   └── sidekick-logo.png
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
└── features/
    └── playground/
        ├── content.js
        └── monaco-bridge.js
```

---

## Development

1. Clone this repository:
   ```bash
   git clone https://github.com/whypriyansshu/nst-sidekick-extension.git
   ```
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the cloned repository folder.
3. Open `https://my.newtonschool.co/playgrounds` (or `/playground/code/*`) in Chrome.
4. After editing any file, click **Reload** on the extension card in `chrome://extensions` and refresh the Playground tab.

---

## Known Limitations

- **Live Playground verification pending:** `monaco-bridge.js` and the DOM `.monaco-editor` heuristic depend on Newton Playground's page structure and have not yet been regression-tested across all Playground layouts.
- **Manual installation:** Not yet published on the Chrome Web Store; requires Chrome Developer Mode (`Load unpacked`).
- **Scope:** Editor controls target Newton Playground coding pages; `content.js` also contains an unexposed `nav-portal-dark` style helper not wired to the popup UI.
- **Manifest icon paths:** `manifest.json` currently references `icons/sidekick-logo.png` for all icon sizes even though `16/32/48/128` PNGs exist in `icons/`.

---

## Contributing

1. Fork this repository and create a branch from `main`.
2. Load the extension unpacked via `chrome://extensions` and test against Newton Playground.
3. Keep changes focused and never commit personal tokens, student data, or exported browser storage.
4. Open a pull request describing the change and how it was tested.
