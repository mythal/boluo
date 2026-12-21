# Production Database Recovery Runbook

Restore a pgBackRest backup to a new volume, validate it on a temporary
Machine, then start production on the restored volume. The old Machine and
volume stay untouched for rollback.

The commands use the values in `production/fly.toml`: app `boluo-db`, region
`nrt`, volume `pgdata` mounted at `/var/lib/postgresql`, and database and user
`boluo`. Check them against `fly.toml` and the deployed Machine first.

Safety rules:

- Never restore onto the production volume, and never let two databases accept
  writes at the same time.
- Use verified Machine and volume IDs in destructive commands.
- While two database Machines exist, do not run `fly deploy`, and always pass
  `--machine` to `fly ssh console`.
- `boluo-db.internal` resolves to every started Machine in the app, even with
  `--skip-dns-registration`. While the server runs, a temporary database must
  refuse connections on port 5432: the server tries the next address after a
  refused connection, but not after a failed login. Every Machine gets the
  production `POSTGRES_PASSWORD` secret, which overrides `--env`.
- Temporary Machines also trigger the production alerts.

## 1. Freeze and record

Stop writes and record the current state:

```sh
fly machine stop <server-machine-id> --app boluo-server

fly machine list --app boluo-db
fly volumes list --app boluo-db
fly machine status <old-machine-id> --app boluo-db --display-config

export OLD_MACHINE_ID='<old-machine-id>'
export OLD_VOLUME_ID='<old-volume-id>'
export IMAGE='<image-from-machine-config>'
export STANZA='<PGBACKREST_STANZA-from-machine-config>'
```

Save the full `--display-config` output for comparison in step 6.

## 2. Choose a target and stop the source

- **Latest state:** the volume is lost but the archive is trustworthy.
- **Timestamp:** accidental deletion or corruption, or a drill. Always include
  a timezone, for example `2026-07-27 09:15:00+09:00`.

Recovery cannot cross a gap in the WAL archive; record the actual RPO from the
logs.

If the source is healthy, archive its last WAL first:

```sh
fly ssh console --app boluo-db --machine "$OLD_MACHINE_ID"

gosu postgres psql -U boluo -d boluo -c 'SELECT pg_switch_wal();'
gosu postgres pgbackrest --stanza="$PGBACKREST_STANZA" check
exit
```

Then stop it. Stop a corrupt source immediately and skip the step above.

```sh
fly machine stop "$OLD_MACHINE_ID" --app boluo-db --timeout 120
```

## 3. Create a temporary Machine

```sh
fly volumes create pgdata --app boluo-db --region nrt --size 10
export RESTORE_VOLUME_ID='<new-volume-id>'

fly machine run "$IMAGE" sleep infinity \
  --app boluo-db \
  --region nrt \
  --volume "$RESTORE_VOLUME_ID:/var/lib/postgresql" \
  --file-secret /run/secrets/pgbackrest-sftp-private-key=PGBACKREST_SFTP_PRIVATE_KEY \
  --env PGBACKREST_STANZA="$STANZA" \
  --vm-memory 1024 \
  --restart no \
  --autostart=false
export RESTORE_MACHINE_ID='<temporary-machine-id>'
```

The volume size must be at least that of the old volume.

## 4. Restore

```sh
fly ssh console --app boluo-db --machine "$RESTORE_MACHINE_ID"
```

The entrypoint only installs the SFTP key when it starts PostgreSQL, so install
it by hand:

```sh
install -d -m 0700 -o postgres -g postgres /run/pgbackrest
install -m 0600 -o postgres -g postgres \
  /run/secrets/pgbackrest-sftp-private-key /run/pgbackrest/id_rsa_sftp

install -d -m 0700 -o postgres -g postgres "$PGDATA"
test ! -e "$PGDATA/PG_VERSION"

gosu postgres pgbackrest --stanza="$PGBACKREST_STANZA" info
```

Confirm the backup status is `ok` and its PostgreSQL version matches the image.
Do not run `initdb`.

Latest state (promotes when the archived WAL runs out; `--target-action` is
only valid with `--type`):

```sh
gosu postgres pgbackrest --stanza="$PGBACKREST_STANZA" --archive-mode=off restore
```

Timestamp:

```sh
gosu postgres pgbackrest --stanza="$PGBACKREST_STANZA" --archive-mode=off \
  --type=time --target='<timestamp-with-timezone>' --target-action=promote \
  restore
```

## 5. Validate

Start read-only on a Unix socket with archiving off:

```sh
gosu postgres pg_ctl -D "$PGDATA" -l /tmp/postgresql.log -w start \
  -o "-c config_file=/etc/postgresql/postgresql.conf -c listen_addresses='' -c unix_socket_directories=/tmp -c default_transaction_read_only=on -c archive_mode=off"
```

The server accepts connections while it still replays WAL, and queries may be
cancelled until replay ends. Wait for `archive recovery complete`:

```sh
grep -E 'redo done|archive recovery complete' /tmp/postgresql.log
```

In the December 2026 drill, restoring the 5.4 GB backup took about 6 minutes
and replaying a day of WAL about 2 minutes. If startup fails, read
`/tmp/postgresql.log` and check `df -h /var/lib/postgresql`.

```sh
gosu postgres psql -h /tmp -U boluo -d boluo -x -c "
SELECT pg_is_in_recovery(),
       current_setting('transaction_read_only'),
       pg_last_xact_replay_timestamp();
"
gosu postgres pg_dump -h /tmp -U boluo -d boluo --schema-only -f /dev/null
```

Expect `pg_is_in_recovery = f`, `transaction_read_only = on`, and a replay
timestamp close to the target. Check any data the incident affected.
Record the recovered time, the backup set, and the durations.

## 6. Cut over

Stop the validation server and release the volume:

```sh
gosu postgres pg_ctl -D "$PGDATA" -m fast -w stop
exit

fly machine destroy "$RESTORE_MACHINE_ID" --app boluo-db --force
```

Clone the stopped old Machine onto the restored volume:

```sh
fly machine clone "$OLD_MACHINE_ID" \
  --app boluo-db \
  --attach-volume "$RESTORE_VOLUME_ID:/var/lib/postgresql"
export NEW_MACHINE_ID='<new-machine-id>'
fly machine status "$NEW_MACHINE_ID" --app boluo-db --display-config
```

Compare the config with the one saved in step 1, and confirm the volume is
`RESTORE_VOLUME_ID` and the old Machine is still stopped. If the old Machine no
longer exists, create the new one from the saved config with
`fly machine run`, naming the restored volume explicitly.

Wait in `fly logs` for the stanza check to pass, then start the server:

```sh
fly machine start <server-machine-id> --app boluo-server
```

Once the app reads and writes normally, take a full backup on the new Machine:

```sh
fly ssh console --app boluo-db --machine "$NEW_MACHINE_ID"

gosu postgres pgbackrest --stanza="$PGBACKREST_STANZA" --type=full backup
gosu postgres pgbackrest --stanza="$PGBACKREST_STANZA" check
```

## 7. Roll back and clean up

Before the new database takes writes, roll back by stopping the server and the
new Machine, then starting the old Machine and the server. Afterwards, rolling
back loses the new writes.

After the observation period, destroy the old Machine before the next
`fly deploy`, then the old volume (irreversible; check the ID first):

```sh
fly machine destroy "$OLD_MACHINE_ID" --app boluo-db
fly volumes destroy "$OLD_VOLUME_ID" --app boluo-db
```
