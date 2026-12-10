# Circuit School

Circuit School is a learning app for systems architecture and AI engineering. Learners work through short missions: read a briefing, make three engineering decisions, and learn from the explanation of each outcome. Everyone signs in with Google, and progress follows them across devices.

![Mission control for a signed-in learner, with progress on the Systems Design and AI Engineering tracks](docs/screenshots/home-signed-in.png)

This repository holds two editions of the app:

- **The hosted edition** (this document): a [Laravel Go](https://laravel.com/go) application with Vue 3 pages rendered through Inertia, and PostgreSQL, run with Docker Compose on one VM. It has Google sign-in, saved progress per account, and an admin area for watching learners and adding content.
- **The standalone edition**: a single static page that saves progress in the browser. See [Standalone edition](#standalone-edition).

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Try it locally](#try-it-locally)
- [Deploy on one VM](#deploy-on-one-vm)
- [Configuration reference](#configuration-reference)
- [Using the app](#using-the-app)
- [Administration](#administration)
- [How it works](#how-it-works)
- [Routes](#routes)
- [Security](#security)
- [Operations](#operations)
- [Development and testing](#development-and-testing)
- [Troubleshooting](#troubleshooting)
- [Standalone edition](#standalone-edition)

## Features

- **72 missions in two tracks**, Systems Design and AI Engineering, at three levels (Foundations, Engineering practice, Interview challenge), including NVIDIA case studies.
- **Google sign-in only.** There are no passwords to store or reset.
- **Progress per account, in PostgreSQL.** Start a mission on one device and resume it on another. Best scores and missed questions are tracked per learner.
- **Answers are graded on the server.** The correct answer never reaches the browser before the learner commits to a choice.
- **A configurable admin account.** The Google account in `ADMIN_EMAIL` becomes admin on first sign-in and can see every learner's progress.
- **Add content with JSON, no redeploy.** Upload new tracks, new topics, or new missions for an existing topic. Changes are validated first and appear for learners immediately.
- **One Go binary** serves the pages, the built assets and the admin area. The curriculum is held in memory and refreshed when it changes.
- **One command to run.** Everything, including the HTTPS proxy and the databases, runs in Docker.

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| W["web<br/>Caddy"]
    W --> A["app<br/>Laravel Go + Inertia/Vue"]
    A --> P[("postgres<br/>users, sessions, runs, curriculum")]
    A -->|OAuth 2.0 + PKCE| G[Google]
```

| Service | Responsibility |
|---|---|
| `web` | Caddy terminates TLS (certificates are issued and renewed automatically), adds security headers, and forwards every request to the app. |
| `app` | One Go binary built with Laravel Go. It signs learners in with Google, renders the Vue pages through Inertia, grades missions, stores progress, and serves the admin area and the built assets. It runs as a non-root user on a read-only filesystem. |
| `migrate` | Runs the database migrations with the same image, then exits. `app` starts only after it succeeds. |
| `postgres` | The source of truth: users, sessions, learner runs, and the curriculum itself. A named volume keeps the data. |
| `mongo` | Only under the `migrate` profile, for the one-time [import from the previous version](#moving-from-the-mongodb-version). Not started normally. |

PostgreSQL sits on an internal Docker network and publishes no ports. Only `web` is reachable from outside.

### Repository layout

```text
compose.yaml            The whole stack
.env.example            Every setting, documented
app/                    The Laravel Go application (see app/AGENTS.md for its conventions)
  routes/web.go         Every page and action
  handlers/             One package per resource: missions, missionactions, progress, admin/..., sociallogin
  course/               Grading, the run state machine and curriculum upload validation (no database code)
  curriculum/           The live curriculum: stored in PostgreSQL, held in memory, and the bundled seed.json
  learning/             Storing and reading learners' runs
  accounts/             Who may sign in and who is an admin
  mongoimport/          The one-time import from the MongoDB version
  database/migrations/  The schema
  resources/js/         Inertia pages (pages/), components and the TypeScript library logic
  tests/feature/        HTTP feature tests against a real PostgreSQL database
deploy/
  ansible/              Playbooks that deploy everything to a VM, and set up a development machine
  Dockerfile            Builds the assets and the Go binary, running the tests that need no database
  Caddyfile             TLS, security headers, caching of built assets
  export.cjs            Turns the standalone curriculum into app/curriculum/seed.json
  api/, web/, mongo-init.js   The previous Go API and Vue SPA, kept until the move is verified
dist/                   The standalone edition (also the source of the bundled curriculum)
docs/screenshots/       Images used in this document
```

## Try it locally

You need Docker with the Compose plugin and a Google OAuth client (see [Create the Google OAuth client](#1-create-the-google-oauth-client); for local use register `http://localhost:8081/auth/google/callback`).

```sh
install -m 600 .env.example .env
```

Edit `.env` for a plain-HTTP trial on port 8081:

```sh
PUBLIC_ORIGIN=http://localhost:8081
CADDY_SITE_ADDRESS=:80
HTTP_BIND=8081
HTTPS_BIND=8444
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
ADMIN_EMAIL=you@gmail.com
APP_KEY=base64:...        # echo "base64:$(openssl rand -base64 32)"
POSTGRES_PASSWORD=...     # openssl rand -hex 32
```

```sh
docker compose up -d --build --wait
```

Open <http://localhost:8081>. Sign in with the Google account you set as `ADMIN_EMAIL` to get the Admin tab.

To work on the code without Docker, see [Development and testing](#development-and-testing).

## Deploy on one VM

You need a Linux VM with Docker Engine and the Compose plugin, a persistent disk, and a domain name. The image build compiles Go and the Vue app and runs the tests, so allow free disk space and a few minutes for the first build.

> **Prefer automation?** [`deploy/ansible`](deploy/ansible/README.md) does all of the steps below from your own machine: installs Docker, configures the firewall, uploads the code, writes `.env` (generating the key and database password), starts the stack and schedules daily backups. You still need the Google client and the DNS record from steps 1 and 2.

### 1. Create the Google OAuth client

1. In Google Cloud Console, open **APIs & Services > Credentials** and create an **OAuth client ID** of type **Web application**.
2. Add the exact redirect URI `https://<your-domain>/auth/google/callback`, for example `https://school.example.com/auth/google/callback`. (The MongoDB version used `/auth/callback`; you can remove that one once you have moved.)
3. Configure the consent screen. While it is in testing mode, add every person who should be able to sign in as a test user, or publish the app.
4. Copy the client ID and client secret.

### 2. Point DNS and open ports

Point an A/AAAA record for your domain at the VM. Allow inbound TCP 80 and 443 (and UDP 443 if you want HTTP/3). Caddy obtains and renews the certificate on its own, which needs both ports reachable from the internet.

### 3. Configure

```sh
install -m 600 .env.example .env
```

Set `PUBLIC_ORIGIN` (HTTPS origin, no trailing slash), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `ADMIN_EMAIL`. Generate the application key and the database password:

```sh
echo "base64:$(openssl rand -base64 32)"   # APP_KEY
openssl rand -hex 32                       # POSTGRES_PASSWORD
```

Optionally set `GOOGLE_WORKSPACE_DOMAINS` to restrict sign-in to your organisation. See the [configuration reference](#configuration-reference).

### 4. Start and verify

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl -fsS https://school.example.com/up
```

`web`, `app` and `postgres` should report `healthy`, and `migrate` should have exited with code 0. Open your domain, sign in, answer a question, then sign in from a second browser and resume the mission. Keep `.env` out of version control (it is git-ignored) and back it up somewhere safe.

## Configuration reference

All settings live in `.env`. Compose refuses to start if a required value is missing.

| Variable | Required | Description |
|---|---|---|
| `PUBLIC_ORIGIN` | yes | The exact origin users visit, with no trailing slash, such as `https://school.example.com`. Becomes the app's `APP_URL`, and the Google redirect URI is this plus `/auth/google/callback`. |
| `GOOGLE_CLIENT_ID` | yes | OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | yes | OAuth client secret. |
| `APP_KEY` | yes | Encrypts cookies and sessions: `base64:` followed by 32 random bytes in base64. Changing it signs everyone out. |
| `POSTGRES_PASSWORD` | yes | Password of the `circuit` database user. PostgreSQL sets it when the volume is first created. |
| `ADMIN_EMAIL` | no | This Google account becomes admin the first time it registers. Existing accounts are never promoted by this setting. |
| `GOOGLE_WORKSPACE_DOMAINS` | no | Comma-separated Google Workspace domains allowed to sign in. Empty allows any verified Google account. The admin account is always allowed. |
| `CADDY_SITE_ADDRESS` | no | What Caddy serves. Defaults to `PUBLIC_ORIGIN`, which enables automatic HTTPS. Use `:80` for plain-HTTP trials. |
| `HTTP_BIND` | no | Host port mapped to Caddy's port 80. Default `80`. |
| `HTTPS_BIND` | no | Host port mapped to Caddy's port 443 (TCP and UDP). Default `443`. |
| `MONGO_APP_PASSWORD` | no | Only for the one-time [import from the MongoDB version](#moving-from-the-mongodb-version). |

The app's own settings (sessions in the database, the in-memory cache, trusting Caddy as a proxy) are fixed in `compose.yaml`.

## Using the app

### Signing in

Anyone can browse the mission library. Starting a mission, or opening **My progress**, asks the learner to sign in with Google.

![The mission library before signing in, with a Sign in with Google link in the header](docs/screenshots/signed-out.png)

### Missions

Pick a track and level, or press **Start mission** on a track card to continue where you left off. Each mission starts with a briefing (with further reading) and then asks three decisions.

![A mission briefing with a button to make the first decision](docs/screenshots/mission-briefing.png)

![A decision with three choices](docs/screenshots/decision.png)

The order of the choices is shuffled for every attempt. After each answer the learner sees why the recommended choice works, why their own choice fell short if it did, and an everyday example.

![Feedback on a wrong answer, with the recommended choice, an everyday example and a comparison of the other choices](docs/screenshots/feedback.png)

At the end the learner sees their score and personal best, and can continue to the next mission, replay, or open their progress.

![The mission result: 3/3 correct decisions, with Next mission, Replay mission and My progress buttons](docs/screenshots/result.png)

Progress is saved after every step. Closing the tab in the middle of a mission and coming back, on any device, resumes at the same decision.

### My progress

**My progress** shows completed missions per track, every mission's best score by level, and a **Review missed questions** list. Opening a missed question lets the learner answer it again; getting it right removes it from the list.

![My progress for a learner, showing missions completed and questions to review](docs/screenshots/my-progress.png)

### Bringing progress from the standalone edition

A learner who used the standalone edition in the same browser is offered an **Import progress** button after their first sign-in. It copies best scores and missed questions into their account. It only appears while the account has no progress, and the old browser save is cleared after a successful import. A save kept under a different address (for example a downloaded copy, or `localhost`) can only be imported from that address.

## Administration

The account named in `ADMIN_EMAIL` sees an extra **Admin** tab with three views.

### Becoming an admin

The admin role is granted **when an account is first created**. Set `ADMIN_EMAIL`, start the stack, and sign in with that Google account. If that account already signed in before `ADMIN_EMAIL` was set, it is not promoted automatically; run this once on the VM:

```sh
docker compose exec -T postgres psql -U circuit -d circuit_school -c "update users set role = 'admin' where email = 'you@example.com'"
```

Replace `admin` with `learner` in the same command to remove the role.

### Overview

The learner count, how many learners have completed each mission and their average best score, and the most recent activity.

![Admin overview with learner count, mission completion and recent activity](docs/screenshots/admin-overview.png)

### Learners

Search by name or email, with 50 learners per page. Each row shows completed missions per track and when the learner was last active.

![The learner list with a search box and per-track progress](docs/screenshots/admin-learners.png)

Open a learner to see their progress per track, every mission they have touched with its best score and state (in progress, finished or imported), and the exact questions they missed.

![One learner's progress per track, their missions, and the questions they missed](docs/screenshots/admin-learner-detail.png)

### Curriculum: add tracks, topics and missions with JSON

The **Curriculum** tab adds learning content without a rebuild or restart. A JSON file can do any mix of:

- add a **new track** (a learning path) with its topics,
- add **topics** to an existing track,
- add **missions** to a new or existing topic,
- update the text of an existing track, topic or mission.

![The Curriculum tab, with the file format, downloads, a paste box and the upload history](docs/screenshots/admin-curriculum.png)

**Workflow**

1. Click **Download the current curriculum** (a backup, and a good starting point) or **Download an example**.
2. Edit the JSON. To add to an existing track or topic, include it by its `id`; list only what you want to add or change.
3. Choose the file or paste it, and click **Validate**. Nothing changes yet. Problems are listed with the exact path in your file.
4. When validation succeeds, click **Apply**. Apply is only enabled for the exact text you validated, so editing the JSON requires validating again.

A rejected upload changes nothing, and each problem names its location:

![A rejected upload listing the unknown topic and the too-short options list, each with its JSON path](docs/screenshots/admin-upload-rejected.png)

A valid upload says exactly what it would add or update:

![A successful validation listing a new track, an updated track, new topics and new missions](docs/screenshots/admin-upload-validated.png)

After **Apply**, learners see the new content straight away, and the change is recorded in the upload history.

![The result after applying: the same summary, confirmed as applied](docs/screenshots/admin-upload-applied.png)

A new track appears on Mission control with the accent colour you chose:

![Mission control with a third track, Security Engineering, in amber](docs/screenshots/new-track.png)

**File format**

```json
{
  "tracks": [
    {
      "id": "security",
      "name": "Security Engineering",
      "description": "Protect systems and data from realistic attacks.",
      "accent": "#f2b84b",
      "topics": [
        {
          "id": "authn",
          "label": "Authentication",
          "readings": [["OWASP Authentication Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html"]]
        }
      ]
    }
  ],
  "missions": [
    {
      "track": "security",
      "topic": "authn",
      "mode": 0,
      "title": "Lock down the login form",
      "brief": "Attackers are trying thousands of stolen passwords against your login page...",
      "questions": [
        {
          "prompt": "Which control stops this attack best?",
          "example": "A bank notices ten cards being tried from one machine.",
          "options": [
            { "label": "Rate limit by IP address and require MFA", "feedback": "Why this is the right answer..." },
            { "label": "Lock the account after 3 failures",         "feedback": "Why this falls short..." },
            { "label": "Ask users to choose longer passwords",      "feedback": "Why this falls short..." }
          ]
        }
      ]
    }
  ]
}
```

**The first option of every question is the correct answer.** The app shuffles the order for each learner, and keeps the key on the server.

| Field | Notes |
|---|---|
| `tracks[].id`, `topics[].id`, `missions[].id`, `questions[].id` | Lowercase letters, digits and dashes, starting with a letter or digit, up to 64 characters. Never change an id once learners have used it. |
| `tracks[].name` | Required for a new track, up to 80 characters. |
| `tracks[].description` | Up to 300 characters. |
| `tracks[].accent` | Optional colour such as `#f2b84b`. Used for the track card, tabs and sprite. The two built-in tracks keep their own colours. |
| `topics[].label` | Required for a new topic, up to 80 characters. A track can have up to 100 topics. |
| `topics[].readings`, `missions[].readings` | Up to 20 `["label", "https://link"]` pairs, `http` or `https` only. A mission without its own readings shows its topic's. |
| `missions[].mode` | Required. The level: `0` Foundations, `1` Engineering practice, `2` Interview challenge. Levels are fixed. |
| `missions[].id` | Optional. Defaults to `<track>-<topic>-<mode>`. Give an explicit id when a topic has more than one mission at the same level. |
| `missions[].track`, `topic` | Must already exist, or be added in the same file. |
| `missions[].title` / `brief` | Required, up to 120 / 2000 characters. |
| `missions[].caseStudy` | Optional `true` to list the mission under **Case studies** instead of **Core missions**. |
| `missions[].questions` | 1 to 10 questions. Question `id` defaults to `<mission id>-q<number>`, and must be unique across the whole curriculum. |
| `questions[].prompt` / `example` | Required, up to 300 / 600 characters. |
| `questions[].options` | 2 to 5 options, each with a `label` (up to 200 characters) and a `feedback` (up to 1000 characters), both required. |

**Rules and guarantees**

- **Nothing is ever deleted.** An upload only adds or updates, and it cannot move an existing mission to another track or topic, because learner progress is tied to its id.
- **Typos are caught.** Unknown fields are rejected rather than ignored, so `"topic"` where `"topics"` was meant is reported.
- **All or nothing.** If any part is invalid, none of it is applied.
- **Safe to repeat.** Uploading the same file twice changes nothing the second time.
- **Learners mid-mission are unaffected.** Each run keeps the questions it started with, so an edit never changes a mission halfway through. **Replay** picks up the new version.
- **Limits.** 5 MB per upload, up to 50 tracks and 1000 missions per file.
- **Where content lives.** PostgreSQL is the source of truth. The bundled curriculum only seeds an empty database on first start, so rebuilding or updating the image never overwrites what you uploaded. The flip side: new missions shipped in a later release of this repository are not applied to an existing database automatically; upload them instead.
- **Several app instances are fine.** An upload locks the curriculum row, and one validated against an older version is refused and must be validated again.

## How it works

### Sign-in

The app uses Laravel Go's [social login](https://laravel.com/go) with Google (OAuth 2.0 authorization code with PKCE and a state check).

1. `/login` (or `/auth/google/redirect`) sends the browser to Google. Pages that need a learner send guests there, and bring them back to the page they asked for afterwards.
2. Google redirects to `/auth/google/callback`. The app requires an email address that Google has verified, and applies the optional Workspace domain allowlist using Google's `hd` claim.
3. It finds the learner by their Google account ID (so a changed email address still matches), or creates the account, granting the admin role if the email matches `ADMIN_EMAIL`. It then logs them in with a session that is remembered across browser restarts.
4. Sessions are stored in PostgreSQL. The session cookie is encrypted with `APP_KEY`, `HttpOnly`, `SameSite=Lax`, and `Secure` over HTTPS. **Sign out** ends the session and clears the page history.

### Grading and progress

- Each learner has one **run** per mission. A run stores a snapshot of the mission's questions, the shuffled order of the choices, the current step, the score, the best score and the missed questions.
- The page only ever receives the choices. After an answer is recorded, the server sends the correct choice and the explanations.
- Every action carries the run's attempt id and revision, and is applied while the run's row is locked. An action from a second tab, a double click or a retry that is behind the saved run changes nothing, and the learner sees the latest step with a short notice.
- The first option in the curriculum is the keyed answer, and the server shuffles with its own random order for each attempt.

### Curriculum

- The curriculum lives in PostgreSQL (`tracks`, `missions`, `curriculum_meta`). Each app process holds it in memory and checks the version every 30 seconds, so an upload, a restore or another instance's change reaches every process on its own.
- On first start, an empty database is seeded from the curriculum bundled in the binary, generated from the standalone edition.
- Pages never include questions or answers in the mission library, only titles, topics, briefings and readings.

### Database tables

| Table | Contents |
|---|---|
| `users` | One row per Google account: email, name, role (`learner` or `admin`), Google account id. |
| `sessions` | Server-side sessions. |
| `runs` | One per learner and mission, unique on `(user_id, mission_id)`. |
| `tracks`, `missions` | The curriculum. |
| `curriculum_meta` | The current curriculum version and the level names. |
| `curriculum_uploads` | The history of uploads: who, when, and what changed. |

## Routes

The app renders pages with Inertia, so there is no separate JSON API. Requests that change data are protected by the framework's CSRF checks (same-site requests only). Pages for learners send guests to Google sign-in; admin pages answer `403` to learners.

| Method and path | Access | Purpose |
|---|---|---|
| `GET /up` | public | `200` once the app has started. Used by health checks. |
| `GET /` | public | Mission control and the mission library, with the learner's scores when signed in. |
| `GET /login`, `GET /auth/google/redirect` | guest | Starts Google sign-in. |
| `GET /auth/google/callback` | guest | Completes sign-in. |
| `POST /logout` | learner | Signs out. |
| `GET /missions/{id}` | learner | Starts or resumes a mission. `?review={question}` reviews a missed question. |
| `POST /missions/{id}/action` | learner | Applies `next`, `answer`, `replay` or `checkReview`. |
| `GET /progress` | learner | Scores and missed questions. |
| `POST /progress/import` | learner | One-time import of a standalone-edition save. |
| `GET /admin` | admin | Overview numbers and recent activity. |
| `GET /admin/learners?q=&page=` | admin | Learners with progress per track, 50 per page. |
| `GET /admin/learners/{id}` | admin | One learner with every run and missed question. |
| `GET /admin/curriculum` | admin | Upload form and history. |
| `POST /admin/curriculum` | admin | Validates an upload, or applies one that was validated against the current version. |
| `GET /admin/curriculum/export` | admin | The live curriculum in upload format. |
| `GET /admin/curriculum/example` | admin | A small valid example upload. |

To list them from the code: `cd app && go run . route:list`.

## Security

- **Authentication.** Google OAuth with PKCE and state, through the framework's social login. Email must be verified. Optional Workspace domain restriction.
- **Sessions.** Server-side sessions in PostgreSQL behind an encrypted, `HttpOnly`, `SameSite=Lax` cookie that is `Secure` over HTTPS. **Sign out** ends the session on the server.
- **Cross-site requests.** The framework's CSRF protection refuses state-changing requests that don't come from the site itself.
- **Answer secrecy.** Correct answers and explanations are only sent after an answer is recorded, and are never in the mission library or the JavaScript bundle. A feature test fails if they leak.
- **Authorization on the server.** The admin role is checked by middleware on every admin route, not just hidden in the UI.
- **Input limits.** Request bodies are size-limited per route, uploads are strictly parsed and validated field by field, and every route has a timeout.
- **Containers.** The app runs as a non-root user in a distroless image with a read-only filesystem and `no-new-privileges`. PostgreSQL is on an internal network and publishes no ports.
- **Transport and headers.** Caddy serves HTTPS with automatic certificates, and sets `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options`.
- **Secrets.** Everything secret comes from `.env`, which is git-ignored and never baked into an image.

This is a single-VM deployment. Keep the VM patched, restrict SSH, and treat the VM as one failure domain (see [Backup](#backup-and-restore)).

## Operations

**Logs and status**

```sh
docker compose ps
docker compose logs --tail=100 web app
```

**Update to a new version.** Pull the new code, then rebuild. Keep the same Compose project name and volumes. Migrations run before the new version starts, and the build fails if a test fails.

```sh
git pull
docker compose up -d --build --wait
```

**Reboots.** Services restart after a VM reboot when Docker is enabled at boot (`systemctl enable docker`).

**Rotating credentials.** PostgreSQL sets the password when its volume is first created. To rotate it, change it inside PostgreSQL (`alter user circuit password '...'`), update `POSTGRES_PASSWORD` in `.env`, and run `docker compose up -d`. Rotating `APP_KEY` signs everyone out.

### Backup and restore

The database holds learner progress, sessions and the curriculum, so one dump covers everything. `pg_dump` reads a consistent snapshot, so the app keeps running.

```sh
(
  set -eu
  umask 077
  docker compose exec -T postgres pg_dump -U circuit -d circuit_school --format=custom > "circuit-school-$(date -u +%Y%m%dT%H%M%SZ).dump"
)
```

Keep an encrypted copy of the dump and of `.env` off the VM, and test a restore on a fresh VM. To restore, stop the app, restore, and start again:

```sh
docker compose stop web app
docker compose exec -T postgres pg_restore -U circuit -d circuit_school --clean --if-exists < backup.dump
docker compose up -d --wait
```

After restoring, sign in and check a learner's progress and the mission library.

### Moving from the MongoDB version

Earlier versions of this repository ran a Go API with MongoDB and Redis. Moving keeps every learner, their progress, the curriculum and the upload history:

1. Back up MongoDB with the previous version's instructions first.
2. Add `https://<your-domain>/auth/google/callback` to the Google OAuth client.
3. Deploy this version. Its `.env` needs `APP_KEY`, `POSTGRES_PASSWORD`, and `MONGO_APP_PASSWORD` from the previous `.env`. The old `mongo_data` volume is kept.
4. Import straight away, before anyone signs in (with Ansible: `ansible-playbook import-mongo.yml`):

   ```sh
   docker compose stop web
   docker compose --profile migrate up -d --wait mongo
   MONGO_IMPORT_URI="mongodb://circuit_app:$MONGO_APP_PASSWORD@mongo:27017/circuit_school?authSource=circuit_school" \
     docker compose run --rm -e MONGO_IMPORT_URI app mongo:import
   docker compose --profile migrate stop mongo
   docker compose up -d --wait
   ```

   Add `--dry-run` to `mongo:import` to only report what MongoDB holds. The import runs in one transaction, and refuses to run once PostgreSQL has learners, so it can't duplicate anything.
5. Learners sign in once more, and find their progress. Sessions are not moved.

Once you are satisfied, the `mongo_data` and `mongo_config` volumes can be removed with `docker volume rm`.

### Scaling notes

The stack is sized for a single VM. The app keeps no state of its own between requests (sessions and the curriculum live in PostgreSQL), so several app containers can run behind Caddy. Move PostgreSQL to a managed service first if you outgrow one VM.

## Development and testing

The application lives in `app/`. You need Go 1.27, Node 24 and a local PostgreSQL; [`deploy/ansible/dev-setup.yml`](deploy/ansible/README.md#development-machine-setup) installs all of them.

```sh
cd app
cp .env.example .env        # set DATABASE_URL, and GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET to sign in
go run . key:generate
go run . migrate
npm ci && npm run build
npm run dev                 # the server, with reload, and Vite
```

Register `http://localhost:8000/auth/google/callback` in the Google OAuth client for local sign-in.

```sh
go test ./...               # unit tests, and feature tests against a fresh PostgreSQL database per package
go vet ./...
npm run check               # format, lint and type checks
npm run types:check         # Vue templates (vue-tsc)
npx vp test run             # library logic
```

The feature tests render pages through the built assets, so run `npm run build` after adding a page. The Docker build runs the tests that need no database.

What is covered:

- **Go:** the mission state machine (answers, replay, review), Google sign-in rules (admin on first registration only, domain allowlist, verified email, matching by Google ID), every page and action over HTTP (including that answers never leak early, stale and out-of-order actions, CSRF, and admin access), the curriculum upload validation and apply flow, the import of a standalone save, and the MongoDB import (including the old document format).
- **TypeScript:** the mission selection and progress logic, tracks added by an admin, and the upload summary.

The bundled seed `app/curriculum/seed.json` is generated from `dist/curriculum.js`, `dist/nvidia.js`, `dist/moe.js` and `dist/mmo.js`. After changing those, run `node deploy/export.cjs app/curriculum/seed.json` from the repository root; the Docker build fails if the seed is out of date.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Google says `redirect_uri_mismatch` | The redirect URI in Google Cloud must be exactly `PUBLIC_ORIGIN` + `/auth/google/callback`, including `https` and any port. |
| `/login` answers 404 | `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is empty; the app logs a warning at start. |
| "CSRF token mismatch" | The page was open across a restart that changed `APP_KEY`, or the request came from another site. Reload the page. |
| `This Google account's organization is not allowed to sign in` | The account's Google Workspace domain is not in `GOOGLE_WORKSPACE_DOMAINS`. |
| Google shows "access blocked" for a tester | The OAuth consent screen is in testing mode; add the person as a test user or publish the app. |
| No Admin tab | The account signed in before `ADMIN_EMAIL` was set, or the email differs. See [Becoming an admin](#becoming-an-admin). |
| An upload is rejected | Read the listed paths. The usual causes are an unknown topic, fewer than two options, a typo in a field name, or an id with capitals or spaces. |
| The site does not get a certificate | DNS must point at the VM and TCP 80 and 443 must be open. Check `docker compose logs web`. |
| `app` never starts | `migrate` failed or PostgreSQL is not healthy; check `docker compose logs migrate postgres`. A changed `POSTGRES_PASSWORD` after the volume was created is the usual cause. |
| `mongo:import` refuses to run | PostgreSQL already has learners. Import into a freshly migrated database, before anyone signs in. |
| Port already in use | Set `HTTP_BIND` and `HTTPS_BIND` to free ports. |

## Standalone edition

The original single-page edition needs no server and no sign-in. Open [dist/index.html](dist/index.html) in a browser to play. The HTML, JavaScript and styles live in the `dist` folder; keep those files together.

To run it on localhost with a stable address (browser saves are per address):

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open <http://127.0.0.1:8000/>. Press Ctrl+C to stop the server.

The game saves answers and progress in the browser. Return with the same browser profile and address to resume each track or review missed questions under **My progress**. Opening the HTML file directly and playing on localhost use separate saves. These saves can be moved into the hosted edition with [Import progress](#bringing-progress-from-the-standalone-edition).

![Mission control in the standalone edition](docs/screenshots/mission-control.png)

![A correct answer with its explanation and an everyday example](docs/screenshots/decision-feedback.png)

![Mission score with Next mission, Replay mission and My progress buttons](docs/screenshots/mission-complete.png)
