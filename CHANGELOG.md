# Changelog

## 0.1.3

- Show a clear retry message when the full workspace list fails to load. Keep the workspace rows and scroll position steady when the message appears or disappears.

## 0.1.2

- Identify the workspace picker by its list, creation controls, and Suno move handler so wording changes are less likely to break it.
- Keep Suno’s scrolling and move controls available if the full list fails to load. Search highlights matches in loaded rows, and Enter jumps between them.

## 0.1.1

- Recognize Suno’s renamed Move to workspace dialog so workspace search and ordering load again.
- Keep selected tracks through workspace creation, verify the move before closing, and let users retry with the workspace already created.

## 0.1.0

- Load all workspace pages using Suno’s authenticated loader and Create selector sort.
- Search the complete workspace list and keep native move and creation behavior.
- Hide workspace thumbnails and retain visible creation controls while the list scrolls.
