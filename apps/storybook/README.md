# Storybook

- [Storybook Documentation](https://storybook.js.org/docs)

## Pane workspace

Open **Panes / Workspace** to arrange sample panes without SPA routing or backend data.
Drag pane handles to move content and the separators to resize neighboring panes or columns.
Separators also support arrow keys (Shift for larger steps) and Escape to cancel a resize.

Run the browser regressions with `npm test --workspace=boluo-storybook`. The tests start Storybook
on port 6175, or reuse an instance already running there. Install Chromium with
`npx playwright install chromium` if it is not available in your environment.
