# Repository Guide

Boluo is a monorepo for an app that helps people play tabletop role-playing games.

See [CONTRIBUTING.md](CONTRIBUTING.md) for maintenance and development guidance and [docs/DESIGN.md](docs/DESIGN.md) for design decisions. Ask for approval before editing the design document. You may propose changes to it.

- Treat questions as requests for an answer. Do any necessary read-only investigation first. Carry out changes when the user explicitly asks for them.
- Use English by default. Follow the existing Chinese-language conventions in `apps/legacy`.
- Use the ignored `.tmp/` directory for temporary development files.
- Do not add `Co-Authored-By` trailers or other AI attribution to commit messages or pull request descriptions.
- Do not push, without the user's explicit permission.
- Keep commit messages simple. Only include the scopes of the main changes. For example, if you add icons as needed while working on UI, omit `icons` from the commit message.

## Planning

Understand the tools and structure already in use before introducing anything new. Favor an architecture that stays easy to maintain and extend over short-term implementation convenience.

When approaches have meaningful tradeoffs, compare two or three and recommend one. Explain the scope, impact, and maintenance cost of each. Consider these options where they differ materially.

- **Smallest change.** Reuse existing code and patterns to solve the problem with minimal added complexity.
- **Balanced approach.** Solve the immediate problem and address closely related issues where the extra work is justified.
- **Root-cause fix.** Address the underlying design issue. Simplify or refactor where it reduces recurring problems and long-term maintenance cost.

A single approach is enough for a small, well-scoped change.

When the requested approach seems indirect for the user's underlying goal (a possible XY problem), point out a more direct option if it would materially help.

## Execution

Tell the user when a problem encountered during the work reveals an opportunity to improve the project, tooling, or workflow. Explain its practical impact.

## UI

Prefer the project's existing components and interaction patterns. Use layout, hierarchy, and familiar conventions to make the interface clear.

## Review

Evaluate feedback from users and tools in context. Check whether the concern applies, assess its practical impact, and explain any tradeoffs that affect the decision.

## Security

Boluo is played among acquaintances who trust each other, so the security model for in-app state is relatively permissive. When weighing tradeoffs, favor simplicity.

## Considerations

- Account for network conditions in mainland China.
- The app is desktop-first, but it must still work on phones.
