# Circuit School

Circuit School is a learning app for systems architecture and AI engineering. Learners work through short missions: read a briefing, make three engineering decisions, and learn from the explanation of each outcome. Everyone signs in with Google, and progress follows them across devices.

![Mission control for a signed-in learner, with progress on the Systems Design and AI Engineering tracks](docs/screenshots/home-signed-in.png)

This repository holds two editions of the app:

- **The hosted edition** (this document): a Vue frontend, a Go API, MongoDB and Redis, run with Docker Compose on one VM. It has Google sign-in, saved progress per account, and an admin area for watching learners and adding content.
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
- [API reference](#api-reference)
- [Security](#security)
- [Operations](#operations)
- [Development and testing](#development-and-testing)
- [Troubleshooting](#troubleshooting)
- [Standalone edition](#standalone-edition)

## Features

- **72 missions in two tracks**, Systems Design and AI Engineering, at three levels (Foundations, Engineering practice, Interview challenge), including NVIDIA case studies.
- **Google sign-in only.** There are no passwords to store or reset.
- **Progress per account, in MongoDB.** Start a mission on one device and resume it on another. Best scores and missed questions are tracked per learner.
- **Answers are graded on the server.** The correct answer never reaches the browser before the learner commits to a choice.
- **A configurable admin account.** The Google account in `ADMIN_EMAIL` becomes admin on first sign-in and can see every learner's progress.
- **Add content with JSON, no redeploy.** Upload new tracks, new topics, or new missions for an existing topic. Changes are validated first and appear for learners immediately.
- **Redis caching** for the shared mission catalog. If Redis is down, the app keeps working from MongoDB.
- **One command to run.** Everything, including the HTTPS proxy and the databases, runs in Docker.

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|HTTPS| W["web<br/>Caddy + Vue app"]
    W -->|"/api, /auth, /healthz"| A["api<br/>Go"]
    A --> M[("mongo<br/>users, sessions, runs, curriculum")]
    A -.->|catalog cache| R[("redis")]
    A -->|OpenID Connect| G[Google]
```

| Service | Responsibility |
|---|---|
| `web` | Caddy terminates TLS (certificates are issued and renewed automatically), serves the compiled Vue app, and forwards `/api/*`, `/auth/*` and `/healthz` to the API. |
| `api` | The Go API verifies Google sign-in, manages server-side sessions, grades missions, stores progress, and serves the admin endpoints. It runs as a non-root user on a read-only filesystem. |
| `mongo` | The source of truth: user profiles, sessions, learner runs, and the curriculum itself. A named volume keeps the data. |
| `redis` | A small, disposable cache (64 MB, least-recently-used eviction, no persistence) for the shared mission catalog. |

MongoDB and Redis sit on an internal Docker network and publish no ports. Only `web` is reachable from outside.

### Repository layout

```text
compose.yaml            The whole stack
.env.example            Every setting, documented
deploy/
  ansible/              Playbook that deploys everything to a VM
  Dockerfile            Builds the Vue app, runs all tests, and builds the Go binary
  Caddyfile             TLS, security headers, routing
  mongo-init.js         Creates the application database user on first start
  export.cjs            Turns the standalone curriculum into the bundled seed JSON
  api/                  Go API (main.go, auth.go, runs.go, course.go, curriculum_admin.go, ...)
  web/                  Vue 3 + Vite app (App.vue, AdminPanel.vue, Decision.vue, logic.js, ...)
dist/                   The standalone edition (also the source of the bundled curriculum)
docs/screenshots/       Images used in this document
```

## Try it locally

You need Docker with the Compose plugin and a Google OAuth client (see [Create the Google OAuth client](#1-create-the-google-oauth-client); for local use register `http://localhost:8081/auth/callback`).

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
# MONGO_ROOT_PASSWORD, MONGO_APP_PASSWORD, REDIS_PASSWORD: any random values, e.g. openssl rand -hex 32
```

```sh
docker compose up -d --build --wait
```

Open <http://localhost:8081>. Sign in with the Google account you set as `ADMIN_EMAIL` to get the Admin tab. `localhost` and `127.0.0.1` are the only hosts where `http://` is accepted for `PUBLIC_ORIGIN`.

## Deploy on one VM

You need a Linux VM with Docker Engine and the Compose plugin, a persistent disk, and a domain name. The image build compiles Go and the Vue app and runs the tests, so allow free disk space and a few minutes for the first build.

> **Prefer automation?** [`deploy/ansible`](deploy/ansible/README.md) does all of the steps below from your own machine: installs Docker, configures the firewall, uploads the code, writes `.env`, starts the stack and schedules daily backups. You still need the Google client and the DNS record from steps 1 and 2.

### 1. Create the Google OAuth client

1. In Google Cloud Console, open **APIs & Services > Credentials** and create an **OAuth client ID** of type **Web application**.
2. Add the exact redirect URI `https://<your-domain>/auth/callback`, for example `https://school.example.com/auth/callback`.
3. Configure the consent screen. While it is in testing mode, add every person who should be able to sign in as a test user, or publish the app.
4. Copy the client ID and client secret.

### 2. Point DNS and open ports

Point an A/AAAA record for your domain at the VM. Allow inbound TCP 80 and 443 (and UDP 443 if you want HTTP/3). Caddy obtains and renews the certificate on its own, which needs both ports reachable from the internet.

### 3. Configure

```sh
install -m 600 .env.example .env
```

Set `PUBLIC_ORIGIN` (HTTPS origin, no trailing slash), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `ADMIN_EMAIL`. Generate three independent passwords:

```sh
openssl rand -hex 32   # run three times: MONGO_ROOT_PASSWORD, MONGO_APP_PASSWORD, REDIS_PASSWORD
```

Optionally set `GOOGLE_WORKSPACE_DOMAINS` to restrict sign-in to your organisation. See the [configuration reference](#configuration-reference).

### 4. Start and verify

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl -fsS https://school.example.com/healthz
```

All four services should report `healthy`. Open your domain, sign in, answer a question, then sign in from a second browser and resume the mission. Keep `.env` out of version control (it is git-ignored) and back it up somewhere safe.

## Configuration reference

All settings live in `.env`. Compose refuses to start if a required value is missing.

| Variable | Required | Description |
|---|---|---|
| `PUBLIC_ORIGIN` | yes | The exact origin users visit, with no trailing slash, such as `https://school.example.com`. Used for the OAuth redirect and for rejecting cross-site requests. Must be HTTPS, except `http://localhost` and `http://127.0.0.1`. |
| `GOOGLE_CLIENT_ID` | yes | OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | yes | OAuth client secret. |
| `ADMIN_EMAIL` | no | This Google account becomes admin the first time it registers. Existing accounts are never promoted by this setting. |
| `GOOGLE_WORKSPACE_DOMAINS` | no | Comma-separated Google Workspace domains allowed to sign in. Empty allows any verified Google account. The admin account is always allowed. |
| `MONGO_ROOT_PASSWORD` | yes | Password for the MongoDB `root` user. Used only for administration and restores. |
| `MONGO_APP_PASSWORD` | yes | Password for the `circuit_app` user, which has `readWrite` on the application database only. |
| `REDIS_PASSWORD` | yes | Password for Redis. |
| `CADDY_SITE_ADDRESS` | no | What Caddy serves. Defaults to `PUBLIC_ORIGIN`, which enables automatic HTTPS. Use `:80` for plain-HTTP trials. |
| `HTTP_BIND` | no | Host port mapped to Caddy's port 80. Default `80`. |
| `HTTPS_BIND` | no | Host port mapped to Caddy's port 443 (TCP and UDP). Default `443`. |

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
docker compose exec -T mongo sh -ec 'exec mongosh --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin circuit_school' <<'EOF'
db.users.updateOne({ email: "you@example.com" }, { $set: { role: "admin" } })
EOF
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
- **Where content lives.** MongoDB is the source of truth. The bundled curriculum only seeds an empty database on first start, so rebuilding or updating the image never overwrites what you uploaded. The flip side: new missions shipped in a later release of this repository are not applied to an existing database automatically; upload them instead.
- **One API instance.** Uploads are serialised within a single API process, so keep `api` at one container.

## How it works

### Sign-in

The API uses the Google OpenID Connect authorization-code flow with PKCE.

1. The browser opens `/auth/login`. The API stores a one-time record (state, nonce, PKCE verifier) for 10 minutes and redirects to Google.
2. Google redirects to `/auth/callback`. The API checks the state against a cookie and the record, exchanges the code, verifies the ID token and its nonce, and requires a verified email.
3. It applies the optional Workspace domain allowlist, creates the user on first sign-in (granting the admin role if the email matches `ADMIN_EMAIL`), and starts a session.
4. The session is an opaque random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie (`__Host-session` over HTTPS). Only a hash of the token is stored in MongoDB, with a 30-day expiry.

### Grading and progress

- Each learner has one **run** per mission. A run stores a snapshot of the mission's questions, the shuffled order of the choices, the current step, the score, the best score and the missed questions.
- The browser only ever receives the choices. After an answer is recorded, the server returns the correct choice and the explanations.
- Every action carries the run's attempt id and revision. If a learner double-clicks, or retries after losing connectivity, the server returns the saved state instead of applying the action twice, and concurrent updates from two devices cannot overwrite each other.
- The first option in the curriculum is the keyed answer, and the server shuffles with its own random order for each attempt.

### Curriculum and caching

- The curriculum lives in MongoDB (`tracks`, `missions`, `meta`). On start, the API loads it into an immutable in-memory snapshot and swaps in a new one after every upload. It re-checks the version every 15 seconds, so a restored backup or a second instance converges on its own.
- The public mission catalog (titles, topics, briefings, readings, never questions) is cached in Redis under a key that includes the curriculum version, for one hour. A new version is a new key, so an upload invalidates the cache without any deletion. If Redis is unavailable the API logs the error and serves the catalog from memory.
- Per-learner data is never cached or shared: every response is sent with `Cache-Control: no-store`.

### MongoDB collections

| Collection | Contents |
|---|---|
| `users` | One document per Google account: email, name, role (`learner` or `admin`), created. |
| `sessions` | Hashed session tokens with an expiry (removed automatically). |
| `logins` | Short-lived sign-in state (removed automatically). |
| `runs` | One per learner and mission, unique on `(user, mission)`. |
| `tracks`, `missions` | The curriculum. |
| `meta` | The current curriculum version and the level names. |
| `curriculum_uploads` | The history of uploads: who, when, and what changed. |

## API reference

Everything is JSON over HTTPS. Requests that change data must come from `PUBLIC_ORIGIN` (the `Origin` header is checked). Endpoints marked *session* need a signed-in cookie, and *admin* endpoints also need the admin role (otherwise `401` when signed out, `403` for a learner).

| Method and path | Access | Purpose |
|---|---|---|
| `GET /healthz` | public | `200` when the API can reach MongoDB. |
| `GET /auth/login` | public | Starts Google sign-in. |
| `GET /auth/callback` | public | Completes sign-in and redirects to `/`. |
| `GET /api/catalog` | public | Tracks, topics, levels and mission summaries. Never questions or answers. |
| `GET /api/me` | public | The signed-in user (`name`, `email`, `isAdmin`), or `null`. |
| `POST /api/logout` | session | Ends the session. |
| `GET /api/progress` | session | The learner's runs: best score, phase, missed questions. |
| `POST /api/import` | session | One-time import of a standalone-edition save. |
| `POST /api/missions/{id}/open` | session | Starts or resumes a mission run. |
| `POST /api/missions/{id}/action` | session | Applies `next`, `answer`, `replay`, `review` or `checkReview` to a run. |
| `GET /api/admin/stats` | admin | Overview numbers and recent activity. |
| `GET /api/admin/users?q=&skip=` | admin | Learners with progress per track, 50 per page. |
| `GET /api/admin/users/{id}` | admin | One learner with every run and missed question. |
| `POST /api/admin/curriculum` | admin | Applies an upload. Add `?dry=1` to validate only. Returns `200` with a summary, `400` or `422` with `errors`. |
| `GET /api/admin/curriculum/export` | admin | The live curriculum in upload format. |
| `GET /api/admin/curriculum/example` | admin | A small valid example upload. |
| `GET /api/admin/uploads` | admin | Recent upload history. |

## Security

- **Authentication.** Google OpenID Connect with PKCE, state and nonce. Email must be verified. Optional Workspace domain restriction.
- **Sessions.** Random 256-bit tokens, stored hashed, in `HttpOnly`, `Secure`, `SameSite=Lax` cookies with the `__Host-` prefix over HTTPS. Sessions expire after 30 days, and **Sign out** deletes the session on the server.
- **Cross-site requests.** `SameSite=Lax` cookies plus a check that every non-GET request carries the exact `PUBLIC_ORIGIN` as its `Origin`.
- **Answer secrecy.** Correct answers and explanations are only sent after an answer is recorded, and are never in the catalog or the JavaScript bundle.
- **Least privilege.** The API connects to MongoDB as `circuit_app`, which can only read and write the application database. The admin role is checked on the server for every admin request, not just hidden in the UI.
- **Input validation.** Uploads are size-limited, strictly parsed, and validated field by field. Requests have a 10-second deadline and bodies are size-limited.
- **Containers.** The API runs as a non-root user with a read-only filesystem and `no-new-privileges`. MongoDB and Redis are on an internal network with passwords, and publish no ports.
- **Transport and headers.** Caddy serves HTTPS with automatic certificates, and sets `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options`.
- **Secrets.** Everything secret comes from `.env`, which is git-ignored and never baked into an image.

This is a single-VM deployment. Keep the VM patched, restrict SSH, and treat the VM as one failure domain (see [Backup](#backup-and-restore)).

## Operations

**Logs and status**

```sh
docker compose ps
docker compose logs --tail=100 web api
```

**Update to a new version.** Pull the new code, then rebuild. Keep the same Compose project name and volumes. The build runs the Go and Vue tests, so a broken change fails before it is deployed.

```sh
git pull
docker compose up -d --build --wait
```

**Reboots.** Services restart after a VM reboot when Docker is enabled at boot (`systemctl enable docker`).

**Rotating credentials.** MongoDB creates its users on first start only. To rotate a database password, change the user's password inside MongoDB, then update the matching value in `.env` and run `docker compose up -d`. Rotating `REDIS_PASSWORD` only needs the `.env` change and a restart.

### Backup and restore

The database holds both learner progress and the curriculum, so one dump covers everything. Stopping the API during the dump gives a consistent copy, and the `trap` restarts it even if the dump fails.

```sh
(
  set -eu
  umask 077
  backup="circuit-school-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
  trap 'docker compose start api' EXIT
  docker compose stop api
  docker compose exec -T mongo sh -ec 'exec mongodump --username circuit_app --password "$MONGO_APP_PASSWORD" --authenticationDatabase circuit_school --db circuit_school --archive --gzip' > "$backup"
)
```

Keep an encrypted copy of the archive and of `.env` off the VM, and test a restore on a fresh VM. To restore, bring up a fresh stack, stop the API, restore into the empty database, and start again. The API loads the restored curriculum when it starts.

```sh
docker compose stop api
docker compose exec -T mongo sh -ec 'exec mongorestore --username root --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --nsInclude "circuit_school.*" --archive --gzip --drop' < backup.archive.gz
docker compose up -d --wait
```

After restoring, sign in and check a learner's progress and the mission library.

### Scaling notes

The stack is sized for a single VM. The API holds the curriculum in memory and serialises uploads within one process, so run exactly one `api` container. If you outgrow one VM, move MongoDB to a managed service first (change the connection in `deploy/api/main.go`), then add API instances (uploads then need a distributed lock).

## Development and testing

Tests run automatically as part of `docker compose build`, so you do not need Go installed. To run them directly:

```sh
# Go API tests (formatting, vet and unit tests) in a container
docker run --rm -v "$PWD/deploy/api":/src -w /src -e GOFLAGS=-buildvcs=false golang:1.27-alpine \
  sh -c 'gofmt -l . && go vet ./... && go test ./...'

# Vue unit tests and a production build (needs Node 24)
cd deploy/web && npm ci && npm test && npm run build
```

What is covered:

- **Go:** the mission state machine (answers, duplicates, replay, review), the import mapping, the Google sign-in rules (admin on first registration only, domain allowlist), the same-origin guard, the Redis catalog cache (including Redis being down and version changes), and the curriculum upload validation (every rejection rule, derived ids, idempotence, the bundled example).
- **Vue:** the mission selection and progress logic, tracks added by an admin, and the upload summary.

To try a change, rebuild the stack with `docker compose up -d --build`; the build fails if a test fails. The bundled seed is regenerated from `dist/curriculum.js`, `dist/nvidia.js`, `dist/moe.js` and `dist/mmo.js` at image build time by `deploy/export.cjs`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Google says `redirect_uri_mismatch` | The redirect URI in Google Cloud must be exactly `PUBLIC_ORIGIN` + `/auth/callback`, including `https` and any port. |
| `Invalid request origin` after signing in | `PUBLIC_ORIGIN` does not match the address in the browser (scheme, host and port). Fix `.env` and run `docker compose up -d`. |
| `Sign-in expired` or `Invalid sign-in state` | The sign-in took longer than 10 minutes, or cookies are blocked. Try again. |
| `Workspace domain is not allowed` | The account's Google Workspace domain is not in `GOOGLE_WORKSPACE_DOMAINS`. |
| Google shows "access blocked" for a tester | The OAuth consent screen is in testing mode; add the person as a test user or publish the app. |
| No Admin tab | The account signed in before `ADMIN_EMAIL` was set, or the email differs. See [Becoming an admin](#becoming-an-admin). |
| An upload is rejected | Read the listed paths. The usual causes are an unknown topic, fewer than two options, a typo in a field name, or an id with capitals or spaces. |
| The site does not get a certificate | DNS must point at the VM and TCP 80 and 443 must be open. Check `docker compose logs web`. |
| `api` is unhealthy at start | Usually MongoDB is still starting, or a password in `.env` changed after the database was first created. Check `docker compose logs api mongo`. |
| Port already in use | Set `HTTP_BIND` and `HTTPS_BIND` to free ports. |
| Catalog is slow or logs show cache errors | Redis is down or its password is wrong. The app keeps working from memory; check `docker compose logs redis`. |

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
