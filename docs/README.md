# LeetAnki documentation

## User documentation

The in-app **Docs** section lives at `/docs`. It is available from desktop navigation and the mobile More menu. Its Markdown articles are in [user-guide](user-guide); [the catalog](../lib/docs-catalog.ts) defines their title, description, group and reading order.

To add or update a guide:

1. Write task-oriented instructions that match the current app. Distinguish desktop-only tools and saved data from local drafts or running sessions.
2. Add the article to `DOC_PAGES` in `lib/docs-catalog.ts` when adding a new file. Use a stable lowercase slug.
3. Link to `/docs/<slug>` (or `/docs` for the overview). Section anchors are generated from heading text; changing a heading can change a deep link.
4. Use relative app routes for actions and other guides. Keep the user guide free of credentials, personal data, and machine-specific file paths.
5. Run `npx vitest run tests/documentation.test.ts` to check content coverage, links/anchors, and search behavior. Run lint/typecheck/build for component or route changes.

Articles are statically built with the app. The same heading IDs drive rendering and the page outline. Documentation search is local to the Docs view, indexes article content and headings, and does not send searches to an external service.

The optional browser check uses a disposable database/profile:

```sh
LEETANKI_DOCS_BROWSER=1 node scripts/test-knowledge-db.mjs tests/docs-browser-db.test.ts
```

## Engineering documentation

[System design](system-design/README.md) contains architecture, implementation details, operational notes and verification records. The dockable workspace notes document [Study](dockable-study-workspace.md), [Practice](dockable-practice-workspace.md) and [Notes](dockable-notes-workspace.md). Keep these technical references separate from the user-facing guides.
