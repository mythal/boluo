# Boluo

A chat application designed specifically for playing RPGs.

![screenshot](https://media.boluochat.com/3e98ead0-fcda-11ee-80b6-08fef1be550e)

This repository is a monorepo containing the following applications:

- `apps/site`: The website frontend. ([Staging environment](https://boluo-site-staging.mythal.workers.dev/))
- `crates/server`: The backend server.
- `apps/legacy`: The legacy version of the Boluo web application. ([Staging environment](https://boluo-legacy-staging.mythal.workers.dev/))
- `apps/spa`: The chat single-page application (SPA). ([Staging environment](https://boluo-app-staging.mythal.workers.dev/))
- [`apps/storybook`](https://boluo-storybook.mythal.workers.dev/): The Storybook instance for UI components.

## Set Up Development Environment

We recommend using the [nix](https://nixos.org/) package manager ([installer](https://github.com/DeterminateSystems/nix-installer)), which is the easiest way to set up the development environment. After installing nix, simply run `nix develop` to enter a shell with all required tools.

If you prefer not to use nix, you can install the following tools manually:

- Node.js (v24+) and npm
- Latest Rust toolchain, [sqlx-cli](https://crates.io/crates/sqlx-cli) and [cargo-nextest](https://nexte.st/).
- Docker or Podman (recommended)

### Frontend Development

For frontend-only development, simply set the `BACKEND_URL` environment variable to point to the staging or production server.

```
npm install

echo "BACKEND_URL=https://boluo-server-staging.fly.dev" > .env.local
npm run dev:spa

# Or simply

BACKEND_URL=https://boluo-server-staging.fly.dev npm run dev:spa
```

You can find testing users in [`crates/server/fixtures/0-users.sql`](https://github.com/mythal/boluo/blob/master/crates/server/fixtures/0-users.sql). Fixture SQL files are generated from [`scripts/fixtures/`](scripts/fixtures/) via `npm run fixtures:generate`.

### Full-stack Development

To develop the server, you must start the development services first.

Rename the example configuration files:

```bash
cp .env.local.example .env.local
# Change ports if needed
cp docker-compose.override.example.yml docker-compose.override.yml
```

Start the development services using `docker-compose`:

```bash
docker-compose up -d
```

You need to set up the `DATABASE_URL` environment variable correctly in `.env.local`. Then initialize the database with fixtures:

```bash
cargo run -p server -- init --fixtures
```

You can find testing users in [`crates/server/fixtures/0-users.sql`](https://github.com/mythal/boluo/blob/master/crates/server/fixtures/0-users.sql). Fixture SQL files are generated from [`scripts/fixtures/`](scripts/fixtures/) via `npm run fixtures:generate`.

#### Start Development Servers

```bash
# Do not connect to the database at first building to avoid migration issues.
SQLX_OFFLINE=true cargo run
cargo run

npm install
npm run build
npm run dev:spa # SPA
npm run dev:site # Website
npm run dev:legacy # Legacy app
npm run storybook # Storybook
```

## Checks

You can run the following commands to check code quality and run tests:

- `cargo check` or `cargo clippy` to check Rust code.
- `cargo test` or `cargo nextest run` to run Rust tests.
- `npm run lint` to run frontend linters.
- `npm run check` to run TypeScript type checker.
- `npm run test` to run frontend tests.

### Chat browser tests

Install the Playwright browsers and run the chat E2E suite from the repository root.

```sh
npm ci
npx playwright install
npm run test:e2e
```

The suite requires the Rust development toolchain and PostgreSQL 18's `initdb` and `pg_ctl` on the path. It starts the Rust server against a fresh temporary database and runs the SPA locally on ports 3635 and 3620. Each test creates its channel and history through the real API. Separate browser sessions exchange live previews and send messages over the app's normal connections.

Use `npm run test:e2e -- --project=chromium` for a single browser. Failed tests leave a trace in `.tmp/playwright`.
For system-provided browsers, set `PLAYWRIGHT_BROWSERS_PATH` to the browser bundle matching the installed Playwright version.

## Database Migrations

Generate new migration files using:

```
sqlx migrate add <migration_name> -r --source crates/server/migrations
```

Generate TypeScript bindings and type-safe query definitions using:

```
cargo run -p server -- types
```

## LLM Usage

I would really like to avoid using LLMs, and I'd rather not have an `AGENTS.md` in this project. However, in today's world, there is little reward or incentive for doing so.

This project is written and designed by humans. LLMs are used mainly for debugging, bug fixes, and tedious work, and are subject to the same strict review as human contributions.

Contributing with LLMs is allowed, but it should be done thoughtfully. You should not use LLMs to cut corners (vibe coding). You need to understand your changes and take responsibility for them. You should not use LLMs to communicate in community spaces, such as writing documentation, reports, or issues.

## Credits

Thanks to the following open source projects:

- [缝合像素字体 / Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font/)
- [lucide icons](https://lucide.dev/)
- [Game Icons](https://game-icons.net/)
