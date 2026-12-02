# Suno Workspace Dialog

An unofficial Firefox extension that improves Suno's Move to Workspace dialog with full-list search, compact rows, and the same recent-activity order used by the Create page's workspace selector.

The complete workspace list loads up front with retries. The list scrolls within the dialog while search and Create Workspace remain visible. Existing workspace moves and keyboard navigation use Suno's controls. Creating a workspace captures selected track IDs before the request, uses Suno's create and move methods, and checks the destination before closing. Failed moves can be retried against the created workspace.

## Local testing

Open Firefox's about:debugging#/runtime/this-firefox, select **Load Temporary Add-on**, and choose the latest **Suno Workspace Dialog (Test)** ZIP under `dist/test/`. Refresh Suno and open a track's **Manage > Move to Workspace** dialog. The temporary add-on lasts until Firefox closes.

Run `npm run build` for local testing. The build appends `.1` to the release version in a temporary copy of the manifest and replaces that test ZIP on each rebuild. Firefox shows the add-on as **Suno Workspace Dialog (Test)**. It shares the release add-on ID so you can switch builds in the same profile.

After live-test approval, bump the release version in the manifest, package.json, and package-lock.json. Run `npm run build:release` to create the approved ZIP at the top level of `dist/`. This command refuses to overwrite an existing ZIP.

## Development

Requires Node.js and npm. Run npm ci, then npm run lint, npm test, and npm run build. Install a Playwright Chromium browser with npx playwright install chromium, or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to an installed Chrome executable before running tests. npm start launches Firefox with the extension for development.

## How it works

The extension reuses Suno's authenticated workspace loader with the selector's sort, max_created_at_last_updated_clip. This reflects recent clip activity rather than a separate visit-history MRU. It fetches all pages and filters the native dialog state.

Firefox page-object access connects to Suno's React context for full-list search. If the full list cannot load, the recognized dialog keeps Suno's pagination and move controls. Search highlights matches in the rows Suno has loaded, and Enter jumps between them. An unrecognized dialog is left unchanged. No account credentials are copied or stored by this extension, and it does not need extension storage or API host permissions.

## Validation

Offline browser fixtures cover selector ordering, eager pagination, search, delegated moves, duplicate injection, and visible Create controls at desktop, narrow, and short viewport sizes. The owner live-tested the extension in Firefox and approved the layout on 3 November 2026. See docs/TESTING.md.

This project is independent of Album Grid for Suno.
