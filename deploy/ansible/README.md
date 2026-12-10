# Deploy with Ansible

Deploys Circuit School to one Debian or Ubuntu VM from your own machine: installs Docker, opens the firewall, uploads the code, writes `.env`, builds and starts the stack, and schedules a daily database backup. Safe to run again at any time.

## What you need

- A VM running Debian or Ubuntu, reachable over SSH, with a user that can `sudo`.
- A domain whose DNS record already points at the VM (Caddy needs this to get a certificate).
- A Google OAuth client with the redirect URI `https://<domain>/auth/google/callback` (see the main README).
- On your machine: a recent `ansible-core` (developed and tested with 2.22) and `rsync`.

```sh
cd deploy/ansible
ansible-galaxy collection install -r requirements.yml
```

## Configure

```sh
cp inventory/hosts.example.yml inventory/hosts.yml
cp inventory/group_vars/circuit_school/vars.example.yml  inventory/group_vars/circuit_school/vars.yml
cp inventory/group_vars/circuit_school/vault.example.yml inventory/group_vars/circuit_school/vault.yml
```

1. `hosts.yml`: the VM's address and SSH user.
2. `vars.yml`: your domain and `circuit_admin_email`.
3. `vault.yml`: the Google client ID and secret, then encrypt it: `ansible-vault encrypt inventory/group_vars/circuit_school/vault.yml`.

The application key (`APP_KEY`) and the database password are generated on first run and stored in `deploy/ansible/.secrets/<host>/` on your machine. **Back that folder up**: the VM's `.env` is rebuilt from it. These files and your real inventory are git-ignored.

## Deploy

```sh
ansible-playbook site.yml --ask-vault-pass
```

The playbook refuses to run with the placeholder values. When it finishes it has checked `https://<domain>/up` from the VM. Sign in with `circuit_admin_email` to get the Admin tab.

| Command | Use |
|---|---|
| `ansible-playbook site.yml --check --diff` | Preview without changing anything. |
| `ansible-playbook site.yml --tags app` | Update the application only: upload, `.env`, rebuild, restart. |
| `ansible-playbook site.yml --tags docker,firewall,backup` | Only those parts. |
| `ansible-playbook import-mongo.yml --ask-vault-pass` | Once, when moving from the MongoDB version (below). |

Every run rebuilds the images (the tests that need no database run during the build, so a failing test stops the deploy before anything restarts), applies database migrations before the new version starts, and never deletes data volumes.

## Moving from the MongoDB version

If this VM ran the previous version (Go API, MongoDB, Redis):

1. Add `https://<domain>/auth/google/callback` to the Google OAuth client.
2. Run `site.yml` as usual. It deploys the new version next to the kept MongoDB volume, and adds the old `MONGO_APP_PASSWORD` from `.secrets/<host>/mongo_app_password` to `.env`.
3. Straight away, before anyone signs in, run `ansible-playbook import-mongo.yml --ask-vault-pass`. It stops the public site, starts MongoDB from its volume, imports learners, runs, the curriculum and the upload history in one transaction, stops MongoDB and starts the site again. It refuses to run if PostgreSQL already has learners, so it can't duplicate anything.

The old `mongo_root_password` and `redis_password` files in `.secrets` are no longer used.

## Settings

Set in `vars.yml` or `vault.yml`. The full list with defaults is in `roles/circuit/defaults/main.yml`.

| Variable | Default | Meaning |
|---|---|---|
| `circuit_domain` | required | The site's domain. |
| `circuit_google_client_id`, `circuit_google_client_secret` | required | Google OAuth client. |
| `circuit_admin_email` | empty | Becomes admin on first sign-in. |
| `circuit_workspace_domains` | empty | Restrict sign-in to these Workspace domains. |
| `circuit_install_dir` | `/opt/circuit-school` | Where the code and `.env` live on the VM. |
| `circuit_install_docker` | `true` | Install Docker Engine from Docker's apt repository. Turn off if Docker is already managed. |
| `circuit_docker_apt_release` | the OS codename | Override when Docker has no repository for your release yet (for example `noble`). |
| `circuit_manage_firewall` | `true` | Allow SSH and the web ports with `ufw`, deny everything else inbound. Check `circuit_ssh_port` first. |
| `circuit_backup_enabled` | `true` | Daily dump to `/var/backups/circuit-school`. |
| `circuit_backup_keep_days` | `14` | How long to keep dumps. |
| `circuit_verify_public` | `true` | Check the public health URL at the end. Needs DNS to be in place. |

## Notes

- **Backups stay on the VM.** The nightly `pg_dump` runs while the app keeps serving. Copy `/var/backups/circuit-school` and your `.secrets` folder somewhere else; restore steps are in the main README.
- **ufw and Docker.** Ports published by Docker bypass ufw rules. This stack only publishes Caddy's ports, so the firewall's job is to close everything else, such as stray services you add later.
- **Changing the database password.** PostgreSQL takes its password when its volume is first created. Changing `.secrets` or `circuit_postgres_password` later will not change an existing database; see "Rotating credentials" in the main README.
- **Existing `.env`.** The playbook owns `.env` on the VM and overwrites it every run.
- **Single VM.** Run the playbook against one host.

## Development machine setup

`dev-setup.yml` prepares your own Debian or Ubuntu (x86_64) machine for the Laravel Go edition. It installs:

- **Go 1.27**: the newest patch release, downloaded from go.dev into `/usr/local/go` with its SHA-256 checked. Pin a release with `-e go_version=go1.27.5`.
- **The Laravel CLI**: a pinned release from `laravel/cli-releases`, SHA-256 checked, installed into `~/.laravel/bin`. The remote install script is not run.
- **Docker access**: adds your user to the `docker` group if Docker is installed.
- **PostgreSQL**: a `circuit` role and the `circuit_school` and `circuit_school_test` databases. The generated password and a ready `DATABASE_URL` line are written to `.secrets/localhost/`.

It also adds Go and the Laravel CLI to `PATH` in `~/.bashrc`.

```sh
cd deploy/ansible
ansible-playbook -i localhost, dev-setup.yml -K
```

Afterwards, open a new terminal. If you were just added to the `docker` group, log out and back in as well. Running the playbook again is safe.
