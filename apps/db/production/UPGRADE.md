# Major Version Upgrade Runbook

Upgrade by dumping the old cluster into a new Machine with a new volume. The
old Machine and volume stay untouched for rollback. The examples upgrade from
18 to 19.

Follow the safety rules in `RESTORE.md`. The new cluster uses a new pgBackRest
stanza, `boluo-pg19`; the old `boluo` stanza keeps its backups. Keep
`production/fly.toml` on the old image and stanza until the cutover.

## 1. Rehearse

Measure the downtime on restored copies before touching production.

1. Restore the latest backup to a temporary Machine with the old image
   (`RESTORE.md` steps 3–5), but start it with
   `-c port=5433 -c listen_addresses=*`, and note its private IPv6 address
   from `fly machine status`.
2. Start a temporary Machine with the new image on a new volume, without
   `PGBACKREST_STANZA` so nothing is archived to the real repository, and
   listening only on localhost:

   ```sh
   fly volumes create pgdata_rehearsal --app boluo-db --region nrt --size 10
   fly machine run '<new-image>' \
     --app boluo-db \
     --region nrt \
     --volume '<rehearsal-volume-id>:/var/lib/postgresql' \
     --env POSTGRES_USER=boluo \
     --env POSTGRES_DB=boluo \
     --vm-size performance-2x \
     --vm-memory 4096 \
     --restart no \
     --autostart=false \
     -- postgres -c config_file=/etc/postgresql/postgresql.conf -c listen_addresses=localhost
   ```

3. On it, run step 2.3 with `OLD_HOST` set to the source's address and
   `-p 5433` added to `pg_dumpall` and `pg_dump`. Record the durations.
4. Destroy both Machines and their volumes.

In the December 2026 rehearsal, `pg_dump` took 4.5 minutes and `pg_restore` 14
minutes, and the volume peaked at 7.3 GB with the dump.

## 2. Cut over

### 2.1 Stop writes

```sh
fly machine stop <server-machine-id> --app boluo-server
```

### 2.2 Start the new Machine

```sh
export OLD_MACHINE_ID='<old-machine-id>'
# 12 GB leaves room for WAL that waits to be archived during the restore.
fly volumes create pgdata --app boluo-db --region nrt --size 12
# Clone with sleep so the old image does not initialize the new volume.
fly machine clone "$OLD_MACHINE_ID" \
  --app boluo-db \
  --attach-volume '<new-volume-id>:/var/lib/postgresql' \
  --override-cmd 'sleep infinity'
export NEW_MACHINE_ID='<new-machine-id>'
fly machine update "$NEW_MACHINE_ID" \
  --app boluo-db \
  --image '<new-image>' \
  --command 'postgres -c config_file=/etc/postgresql/postgresql.conf' \
  --env PGBACKREST_STANZA=boluo-pg19 \
  --vm-size performance-2x \
  --vm-memory 4096
```

Check `fly machine status "$NEW_MACHINE_ID" --display-config` against the old
Machine, and wait in `fly logs` for the `boluo-pg19` stanza check to pass.

### 2.3 Migrate the data

```sh
fly ssh console --app boluo-db --machine "$NEW_MACHINE_ID"

export OLD_HOST="<old-machine-id>.vm.boluo-db.internal"
export PGPASSWORD="$POSTGRES_PASSWORD"
export DUMP=/var/lib/postgresql/dump/boluo.dump
install -d -o postgres -g postgres "$(dirname "$DUMP")"

# Copy roles such as pghero; boluo already exists.
gosu postgres pg_dumpall -h "$OLD_HOST" -U boluo --roles-only \
  | grep -v -E '^(CREATE|ALTER) ROLE boluo( |;)' > /tmp/roles.sql
gosu postgres psql -U boluo -d boluo -v ON_ERROR_STOP=1 -f /tmp/roles.sql

# The pghero views fix the old version's columns; pghero.sql recreates them.
time gosu postgres pg_dump -h "$OLD_HOST" -U boluo -d boluo \
  --format=custom --exclude-schema=pghero --file="$DUMP"
time gosu postgres pg_restore -U boluo -d boluo --exit-on-error --jobs=2 "$DUMP"
gosu postgres vacuumdb -U boluo -d boluo --analyze-only
rm "$DUMP"
exit

fly ssh console --app boluo-db --machine "$NEW_MACHINE_ID" \
  -C 'gosu postgres psql -U boluo -d boluo -v ON_ERROR_STOP=1' < apps/db/pghero.sql
```

`pg_dump` and `pg_restore --exit-on-error` stop on any error, so clean exits
mean every table was copied. Compare `max(version)` of `_sqlx_migrations` and
the row counts of a few small tables, such as `users` and `spaces`, with the old
database. Skip `messages`: counting it on the old Machine takes minutes.

### 2.4 Switch over

```sh
fly machine stop "$OLD_MACHINE_ID" --app boluo-db
fly machine update "$NEW_MACHINE_ID" --app boluo-db --vm-size shared-cpu-1x --vm-memory 1024
fly machine start <server-machine-id> --app boluo-server
```

Once the app reads and writes normally, vacuum (it does not block the app; the
restored tables have no visibility maps yet) and take a full backup:

```sh
gosu postgres vacuumdb -U boluo -d boluo
gosu postgres pgbackrest --stanza=boluo-pg19 --type=full backup
gosu postgres pgbackrest --stanza=boluo-pg19 check
```

Finally, set the new image and `PGBACKREST_STANZA = 'boluo-pg19'` in
`production/fly.toml`.

## 3. Roll back

Before the new database takes writes: stop the server and the new Machine, then
start the old Machine and the server. Afterwards, rolling back loses the new
writes.

## 4. Clean up

After the observation period, destroy the old Machine, then the old volume
(irreversible; check the ID first). Delete the old stanza's backups when they
are no longer needed.
