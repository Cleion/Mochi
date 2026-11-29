# Mochi: A Tiny Browser Buddy

Mochi is a lightweight Chromium extension with a small animated companion that helps with everyday browsing problems. It needs no account or API key, and has no build step or external libraries.

> **Status:** early version (v0.3). It has been tested in Chromium on local test pages. Some features, including live lookups and translation, still need testing in everyday browsers.

## Features

- **Save tabs with notes:** remember why you kept a page, and choose how long to keep it.
- **Draft recovery:** restore supported form fields after closing a tab.
- **Autofill:** fill empty, recognised fields with your saved details. It never submits the form.
- **Tab helper:** put idle tabs to sleep in one click and view live computer memory use.
- **Upload fixer:** convert and compress images to JPG, PNG, WebP or a one-page PDF.
- **Explain and translate:** select text to get a definition, a Wikipedia match or a translation.
- **A lively companion:** Mochi settles along the edges of the page, reacts to your cursor and changes poses around selected text. It also has Calm and Still modes.

## Installation

Requires a desktop Chromium browser, version 121 or newer.

1. Download or clone this repository.
2. Open `chrome://extensions` (or your browser's extensions page).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Pin Mochi to the toolbar and reload your open tabs.

## Usage

- Click the toolbar icon or Mochi to open the panel.
- Select text and click **Explain**, or press `Alt+Shift+E`.
- Drag Mochi to move it.
- Change its behaviour and storage options in **Settings**.

## Privacy

- Drafts, saved tabs and profile details are stored in your browser **without encryption**.
- By default, drafts expire after 3 days and saved tabs after 14. Saving a tab keeps its draft just as long. Submitted drafts are kept for 1 hour.
- Storage is limited to 50 drafts and 100 saved tabs. The oldest are removed first.
- Fields that look like passwords, card numbers or ID numbers are skipped, but this check can miss some. Turn off drafts on sensitive sites.
- Text sent for dictionary lookup goes to dictionaryapi.dev or Wikipedia. Short phrases may be looked up too. The Google buttons send text to Google.
- Mochi requests access to websites so it can work on the pages you visit.

## Limitations

- Draft recovery does not cover every editor or form. Canvas editors such as Google Docs, embedded frames and chosen files are not supported.
- The upload fixer works with images only.
- Built-in translation depends on browser support and may need to download a language pack.
- Regular Chrome does not give this extension per-tab or total browser memory. Process memory figures need a separate Dev edition manifest with the `processes` permission, running on Chrome Dev. That view has only been tested with simulated data.
- Mochi cannot appear on the browser's tab bar or on restricted pages such as `chrome://` pages.

## Feedback

Bug reports and suggestions are welcome through GitHub Issues. Include your browser version and the steps to reproduce the problem. Remove personal information from screenshots.
