# Testing

The owner confirmed the extension and corrected Create Workspace layout in Firefox on 3 November 2026.

Automated checks: Mozilla web-ext lint; offline Chromium fixtures for selector sort, full pagination, filtering, native callback delegation, duplicate injection; layout bounds and scrolling at 991×884, 600×500, 375×640, and 991×400. Layout tests write artifacts/layout-preview.png.

The fixtures model Suno state and layout. They do not replace Firefox integration testing or guarantee compatibility with future Suno changes.

Create-and-move regression fixtures cover selection clearing during asynchronous creation, close timing, destination membership checks, creation failure, move failure, retry without duplicate creation, and Enter-key submission. The owner confirmed the updated build in Firefox before approving release 0.1.1. The workspace picker regression fixture uses Suno’s current title casing.

For 0.1.2, the owner confirmed the hardened test build in Firefox. Browser fixtures cover renamed controls, unrelated dialogs, failed full-list loading with native pagination and moves, and recovery after retry.
