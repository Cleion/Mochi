# Mochi - Browser Buddy (v0.3)

## Install (about a minute)
1. Unzip. Keep the `mochi` folder somewhere permanent.
2. Open chrome://extensions (Edge: edge://extensions, Brave: brave://extensions).
3. Turn on Developer mode, click "Load unpacked", pick the `mochi` folder.
4. Pin Mochi to the toolbar and reload tabs that were already open.

Needs Chromium 121 or newer. No account, API key or build step.

## Use
- Open the panel: click the toolbar icon or the character. Drag the character to move it.
- Tabs: add a note, pick how long to keep it, Save. Closed unfinished work is listed here; the toolbar badge counts it.
- Drafts: save automatically. Reopen the page and press Restore.
- Forms: save your details once, then "Fill this page's form".
- Speed: updates by itself while open. "Sleep idle tabs" works in one click.
- Files: convert an image, then download it or put it in the page's upload box.
- Explain: select text and press Explain, Alt+Shift+E, or right-click. Esc closes.

## Character
- Stands for 5 seconds (3 or 10 optional), then takes a spot: near the top, the top edge or a logo; otherwise the nearer side.
- Stays there. In Playful it occasionally changes position on the same edge. After 45 quiet seconds it closes its eyes.
- When the cursor leaves through the top of a page, Mochi waits at the top edge. This also happens when heading to the address bar.
- All tabs share the position. Logo spots are page-specific; other tabs show the top edge instead.
- It cannot be drawn on the browser's tab bar. Pages where extensions cannot run do not show it.
- Keyboard-only tab switching keeps the last shared position.
- Settings offer Playful, Calm and Still. Reduced-motion settings stop animation.

## Limits
- Drafts cover normal text boxes, dropdowns, checkboxes and simple rich-text boxes. Not canvas editors
  such as Google Docs, embedded frames, chosen files, or in-app state that is not in a form field.
  Rich text returns as plain text. A page that changes its fields or address may not restore.
- The last half second of typing can be lost if the browser crashes or a tab closes abruptly.
- Does not run on chrome:// pages, the Web Store or the built-in PDF viewer.
- Regular Chrome gives extensions no per-tab or browser memory. It shows live computer memory and page size,
  which is not memory. The Dev edition shows process memory and a total, and needs the Chrome Dev channel.
  Tabs sharing a process share one figure.
- Upload fixing handles images only.
- Translation needs the browser's built-in Translator (desktop); otherwise use the Google Translate button.

## Data
Stored in this browser only, without encryption. Drafts expire after 3 days (1 or 7 optional);
saved tabs after 1 to 30 days; submitted drafts after 1 hour. Cleanup runs hourly while the browser is open.
Expired items are never shown. Saving a tab keeps its draft as long as the tab.
Caps: 50 drafts, 100 saved tabs (oldest removed first, even if not expired).
Private windows are not saved. Sensitive-looking fields are skipped, but the check is not perfect.
Text you ask Mochi to explain is sent to dictionaryapi.dev or Wikipedia. Google buttons send it to Google.
