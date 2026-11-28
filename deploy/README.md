# Lightsail deployment

The production host is `ourshare-web` (Ubuntu 24.04, x86-64, 2GB), static IPv4
`3.20.17.6`. The planned URL is `https://ourshare.3-20-17-6.sslip.io`.
It depends on the third-party sslip.io DNS service. Caddy obtains and renews TLS
certificates after DNS and ports 80/443 are reachable.

`compose.yaml` at the repository root is for development. Production files live in
`deploy/lightsail/` and are installed under root-owned `/opt/ourshare`. Only Caddy
publishes ports. PostgreSQL data and Caddy certificates use persistent named
volumes. Never run `docker compose down -v` on the production server.

## Initial setup

1. Add the deployment public key to Ubuntu's authorized_keys using the AWS browser
   SSH terminal, and read the server's ED25519 host fingerprint there.
2. Run `bash deploy/setup-lightsail.sh 'SHA256:verified-fingerprint'` on the Mac.
   This verifies the server, installs the configuration, generates the database
   password on the server, restricts this SSH key to deploy/backup commands, and
   sets the two GitHub Actions secrets without printing the private key.
3. Commit and push the reviewed files to `prototype`. The workflow tests the app,
   builds an immutable ECR image, sends a short-lived registry token over SSH,
   starts all containers, and checks HTTPS. No permanent AWS credentials are
   stored on the server. The deployment takes a database backup before replacing
   an existing app and retains the previous application image locally.

Bootstrap can be rerun using the Lightsail browser SSH connection if needed;
the deployment key intentionally cannot open an unrestricted shell after setup.
Configuration changes require reinstalling the production files through that
maintenance connection. Normal app changes deploy on a push to `prototype`.

The database starts empty; production demo accounts are disabled. Register new
accounts when verifying the deployed app. Local development data is separate.

## Backups and recovery

Daily pg_dump custom archives are saved in `/var/backups/ourshare`, with local
seven-day retention. A separate daily workflow saves a copy as an artifact in
this private GitHub repository for seven days. Run that workflow manually after
first deployment and confirm an artifact exists. GitHub schedules may be delayed;
check workflow failures. If making the repository public, first remove sensitive
backup artifacts and move off-host backups elsewhere. The workflow skips public
repositories. Artifact storage remains subject to GitHub's allowance and billing.

The server's `/opt/ourshare/.env` contains the database password and must stay
private. It is generated once and preserved on setup reruns.

To test a downloaded backup without touching production data, in the AWS browser
terminal copy the dump to a private path, create a temporary database, and restore
with `pg_restore --exit-on-error --no-owner --no-privileges` into that database.
Check expected table counts and then drop only that temporary database. A listing
check runs when backups are created; it does not replace a full restore drill.

For an application rollback, use the AWS browser SSH terminal to change APP_IMAGE
in `/opt/ourshare/.env` to the previous ECR tag, then run from that directory:

```sh
sudo docker compose up -d --no-deps --wait app
```

Automatic app rollback on a failed startup does not undo schema migrations.
Use backward-compatible migrations. Database restoration is a separate maintenance
operation that can lose writes after the backup; review before performing it.

## Verification still required after setup

- Successful deployment and private backup workflows, HTTPS health response.
- Sign up/login, room membership, bills and roommate settlement in the hosted UI.
- Container restart preserves accounts and app data; backup restore drill.
- Delete the unused RDS instance and any unwanted retained snapshots/backups.
- Restrict management SSH access once the deployment connection is verified.
