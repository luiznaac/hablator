# AGENTS.md — hablator monorepo

Two lanes, one repo:

- **`backend/`** — the FastAPI hexagonal service (the notification hub's API). All backend commands run from `backend/` (`cd backend && uv run poe <task>`). Its architecture, conventions and the rules for evolving it are in [backend/AGENTS.md](backend/AGENTS.md) — read that before touching `backend/`.
- **`frontend/`** — the React/Vite SPA (the debug UI). Commands run from `frontend/` (`npm --prefix frontend run <script>`). Details in [frontend/AGENTS.md](frontend/AGENTS.md).

The legacy `POST /send-email` contract is served by the backend's compatibility adapter (`backend/src/hablator/httpapi/controller/legacy_email_controller.py`) over the hub's email channel; the old single-file `hablator.py` proxy is gone. Golden fixtures in `backend/tests/integration/test_legacy_send_email.py` pin its responses byte-for-byte.

## The one cross-cutting rule

`frontend/src/api/types.ts` is a hand-maintained mirror of `backend/src/hablator/httpapi/schema.py`. Any change to a response/request DTO on one side must update the other in the same commit.

## Tooling

Root `package.json` holds script shims only (`npm run be:check`, `npm run fe:build`, `npm run check`, `npm run db`, `npm run db:migrate`, `npm run db:generate`, `npm run up`). It has no dependencies and is not a real package. `.pre-commit-config.yaml` lives at the root and scopes hooks by path (`^backend/`, `^frontend/`), and carries `no-commit-to-branch` — the git/PR conventions are enforced there, not merely stated.

Third-party install/build (`uv sync`, `npm ci`, the image build) runs in the salgadinhos sandbox, never on the host or in an agent session; the rule and the runbook are in `salgadinhos` at `global/AGENTS.md` → "Sandbox for third-party installs" and `docs/salgadinhos/sandbox-bootstrap.md`.

## Code map

- [docs/code-map.md](docs/code-map.md) — the repo index and the cross-lane seam
- [backend/docs/code-map.md](backend/docs/code-map.md)
- [frontend/docs/code-map.md](frontend/docs/code-map.md)

## Coding standards

- [backend/CODING_STANDARDS.md](backend/CODING_STANDARDS.md)
- [frontend/CODING_STANDARDS.md](frontend/CODING_STANDARDS.md)

## Config & secrets

All backend config is env vars (`pydantic-settings`, nested keys with `__`); the reference is [backend/AGENTS.md](backend/AGENTS.md) §Configuration, and the versioned [backend/.env.example](backend/.env.example) records the env vars and their dev fixtures. Copy it to `backend/.env` (gitignored) — pydantic-settings loads that file for `cd backend && uv run poe run`. `docker compose up` reads the repo-root environment instead, for the `API_*` / `OTEL_*` values it passes through.

No real secret value is committed or defaulted in code: `MAILGUN__API_KEY` (the email provider secret) and `AUTH__API_TOKEN` (the new API's Bearer token) have no default and their absence fails the boot loudly; `MYSQL__PASSWORD` defaults to empty. The single secrets doc is `docs/salgadinhos/secrets.md` in the salgadinhos repo.

## Docker

One image (repo-root `Dockerfile`, multi-stage) ships backend + frontend together: `supervisord` runs `uvicorn` (API, `API_PORT`/8080) and `nginx` (`deploy/nginx.conf.template` — serves the built SPA on `WEB_PORT`/8081 and reverse-proxies `/api` → uvicorn). The SPA holds no token: nginx injects `Authorization: Bearer ${AUTH__API_TOKEN}` for `/api/` (the template and `entrypoint.sh`'s `envsubst` carry the variable), and the Vite dev proxy mirrors it from `frontend/.env`. Those container-internal ports are fixed, and the image pins `MYSQL__PORT=3306` for its external database. No DB in the image. `docker-compose.yml` at the root adds MySQL for full-stack / DB-only local runs, publishing the host side on hablator's assigned block — `api` 8140, `web` 8141, `mysql` 8142 — recorded in [`.salgadinhos/ports.json`](.salgadinhos/ports.json) and listed in [README.md](README.md#quickstart); the Vite dev server uses `frontend-dev` 8143. The schema comes from `backend/alembic/versions/*.py`, applied by `python scripts/migrate.py` from `deploy/entrypoint.sh` before the app starts — see [backend/AGENTS.md](backend/AGENTS.md) §Database migrations. The dedicated `.github/workflows/docker-publish.yml` publishes `luiznaac/hablator` only on a deliberate `v*` release tag — immutable semver, major.minor and short-SHA tags, with `latest` moving only on a release — and builds the same image with `push: false` on pull requests, so a merge to `master` never publishes. Releases are cut on an explicit maintainer instruction through the family's [`create-release`](https://github.com/luiznaac/salgadinhos/blob/master/skills/create-release/SKILL.md) flow, which drives `scripts/release.sh`; the curated history lives on the [Releases page](https://github.com/luiznaac/hablator/releases). The build-and-publish steps are in [docs/runbooks/docker.md](docs/runbooks/docker.md).

## Acceptance surface

**Surface kinds**: `HTTP` (the backend API) and `Browser` (the debug SPA).

**Run story**: from the repo root, `docker compose up -d mysql` brings MySQL 9.4.0 up on `mysql`
(host `8142`); a local Mailgun stub stands in for the provider on `8199`; `uv run poe migrate` then
`uv run poe run` in `backend/` apply the schema and serve the API on `api`
(`http://localhost:8140`) pointed at the stub; `npm run dev` in `frontend/` serves the SPA on
`frontend-dev` (`http://localhost:8143`), whose `/api` proxy forwards to the API. Acceptance boots
that stack, drives the API over HTTP and the SPA through the browser surface, then tears it down.

**Runbook**: [docs/runbooks/acceptance.md](docs/runbooks/acceptance.md) — the bootstrap-only
per-service `start`/`ready`/`stop` commands, in start order.

**Validation manifest**: [docs/acceptance/dependency-smoke.json](docs/acceptance/dependency-smoke.json)
— the dependency-update smoke. Against the runbook stack (mailgun stub, `APP_ENV=test`) it drives
the console through send email → history, then the stub's first-attempt `500` → Retry, asserting the
delivery flips to succeeded. Run it with the `self-served-acceptance` skill over this runbook.

**Declared gap — push/ntfy**: push is not covered by the smoke. There is no offline ntfy path — an
unconfigured push channel answers `422` and configuring it needs a reachable `NTFY__BASE_URL` — so a
dependency bump that only touches the push provider is not regression-gated here. The manifest
covers the email path only, deliberately.

## Scaffold lineage

Each lane is a project instantiated from `environments` by `tools/new-project.mjs` and grafted here; the lineage pins live in `.salgadinhos/backend.yml` (`python` scaffold) and `.salgadinhos/frontend.yml` (`react` scaffold), advanced only by `template-propagate`. Don't hand-copy or hand-rename scaffold files.

## Issue tracker

Issues live as GitHub issues. The current effort is charted as a wayfinder map: [Hablator as a notification hub](https://github.com/luiznaac/hablator/issues/1).

## Documentation

- [Family documentation standard](https://github.com/luiznaac/salgadinhos/blob/master/docs/documentation-standard.md) — the doc set, README spine and repo-page rules this repo follows.
- [`refresh-docs` skill](https://github.com/luiznaac/salgadinhos/tree/master/skills/refresh-docs) — the audit and refresh instrument for those rules.
- Run the audit when a change hits the standard's change-kind matrix; the README's `## Docs` is the document index.
