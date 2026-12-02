# Circuit School

Circuit School is a personal learning assistant for systems architecture and AI engineering. Practice both subjects through interactive missions and case studies.

## Deploy on one VM with Docker Compose

Install Docker Engine and the Compose plugin on a Linux VM with persistent disk. The image builds include Go, Node, and the Vue compiler. Point your domain's DNS at the VM and allow inbound TCP ports 80 and 443. Caddy obtains and renews the HTTPS certificate. The Go API, MongoDB, and Redis use Compose networking.

1. In Google Cloud, create a **Web application** OAuth client. For a site at `https://school.example.com`, register the exact redirect URI `https://school.example.com/auth/callback`. Configure the consent audience and test users or publishing status as appropriate.
2. From the repo root, run `install -m 600 .env.example .env`. Set `PUBLIC_ORIGIN` to your HTTPS origin without a trailing slash, and enter the Google client ID and secret. Generate separate values for the three database and cache passwords with `openssl rand -hex 32`. Set `GOOGLE_WORKSPACE_DOMAINS` if access should be limited to particular Google Workspace domains. Set `ADMIN_EMAIL` to the Google account that should administer the school: it becomes an admin the first time it signs in (existing accounts are never promoted) and gets an **Admin** tab with learner counts, mission completion and recent activity.
3. Validate, build, and start the stack.

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl -fsS https://school.example.com/healthz
```

Open the configured origin, sign in, answer a mission question, then sign in from a second browser and resume it. The catalog is public. Playing and saving progress use Google sign-in. Learners who used the standalone edition are offered a one-time **Import progress** prompt after their first sign-in, as long as the browser still holds the old save and the account has no progress yet. Saves held under a different address (for example `localhost` or a downloaded copy) can only be imported from that address.

| Service | Responsibility |
|---|---|
| `web` | Caddy terminates TLS, serves the compiled Vue app, and forwards `/api/*`, `/auth/*`, and `/healthz` to Go. |
| `api` | Go verifies Google sign-in, manages server-side sessions, grades missions, and records progress. Each run keeps a snapshot of its questions and shuffled choices. |
| `mongo` | A named volume stores user profiles, sessions, catalog versions, and mission runs. The API uses an account scoped to the application database. |
| `redis` | A bounded, disposable cache holds the shared mission catalog. Reads fall back to MongoDB when the cache is down. |

**Operation.** Use `docker compose logs --tail=100 web api` for diagnostics and `docker compose up -d --build --wait` after updating the checkout. Services restart after a VM reboot when Docker is enabled at boot. Keep the same Compose project name and volumes across releases. Mongo initializes credentials on first startup. For rotation, change each Mongo user's password in the database and then update the matching environment value.

**Recovery.** This VM is a single failure domain. Keep an encrypted off-VM copy of the Mongo dump and the deployment secrets, and test restoring to a fresh VM. For a consistent standalone dump, briefly pause API writes by stopping the API during backup. The following commands archive the application database and restart the API even if the dump fails.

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

To restore, initialize a fresh stack and stop the API. Run the following against the **fresh destination database**, substituting your archive path. After startup, check a learner's saved progress.

```sh
docker compose stop api
docker compose exec -T mongo sh -ec 'exec mongorestore --username root --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --nsInclude "circuit_school.*" --archive --gzip --drop' < backup.archive.gz
docker compose up -d --wait
```

### Manage learners and content (admin)

The account named in `ADMIN_EMAIL` gets an **Admin** tab with three views.

- **Overview:** learner count, completion per mission, recent activity.
- **Learners:** search every learner and open one to see their progress per track, each mission's best score, and the questions they missed.
- **Curriculum:** upload JSON to add a new track, add topics to a track, or add missions to a topic, with no rebuild or restart. **Validate** first (nothing changes), then **Apply**. Learners see the new content straight away.

MongoDB is the source of truth for content. The bundled curriculum only seeds an empty database on first start, so later image updates never overwrite what an admin uploaded. Uploads only add or update: nothing is deleted, and a mission can never move to another track or topic, because learner progress is tied to its id. A learner halfway through a mission keeps the questions they started with; **Replay** picks up the edit.

Use **Download the current curriculum** to get a backup or a starting point, and **Download an example** for a minimal file. The format:

```json
{
  "tracks": [{
    "id": "security", "name": "Security Engineering", "description": "…", "accent": "#f2b84b",
    "topics": [{ "id": "authn", "label": "Authentication", "readings": [["OWASP", "https://…"]] }]
  }],
  "missions": [{
    "track": "security", "topic": "authn", "mode": 0, "title": "…", "brief": "…",
    "questions": [{
      "prompt": "…", "example": "…",
      "options": [{ "label": "the correct answer", "feedback": "…" }, { "label": "…", "feedback": "…" }]
    }]
  }]
}
```

- **The first option of every question is the correct one.** The player shuffles the order for each learner.
- To add to an existing track or topic, name it by its `id`; only the topics and missions you list are added or changed.
- `mode` is the level: 0 Foundations, 1 Engineering practice, 2 Interview challenge. The levels themselves are fixed.
- Mission `id` defaults to `track-topic-mode` and question ids to `<mission id>-q<n>`; give an explicit `id` when a topic has more than one mission at the same level. Ids use lowercase letters, digits and dashes.
- Limits: 1-10 questions per mission, 2-5 options per question, `http(s)` reading links, 5 MB per upload.
- Unknown fields and typos are rejected with the path of the problem (for example `missions[3].questions[1].options`), and a rejected upload changes nothing.
- Run a single API container: uploads are serialized within one process.

## Standalone browser edition

Open [dist/index.html](dist/index.html) in your browser to play. The HTML, JavaScript, and styles are bundled in the `dist` folder. Keep those files together.

## Screenshots

### Mission control

![Mission control with the Systems Design and AI Engineering tracks above the mission library](docs/screenshots/mission-control.png)

### Decision feedback

![A correct answer with its explanation and an everyday example](docs/screenshots/decision-feedback.png)

### Mission complete

![Mission score with Next mission, Replay mission and My progress buttons](docs/screenshots/mission-complete.png)

## Run on localhost

For a consistent address for saved progress, open a terminal in the folder containing this README and run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [Circuit School on localhost](http://127.0.0.1:8000/). Press Ctrl+C in the terminal to stop the server.

## Play and resume

Choose **Systems Design** or **AI Engineering**. Select **Start mission** or pick a level and mission from the library. The NVIDIA case studies are available in both tracks.

The game saves answers and progress in your browser. Return using the same browser profile and address to resume each track or review missed questions under **My progress**. Opening the HTML file directly and playing on localhost use separate saves.
