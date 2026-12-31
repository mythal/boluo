-- What cleanup_snapshots.sql would do within the hour, for a snapshot which
-- was just followed by another one.
DELETE FROM document_snapshots
WHERE document_id = $1
  AND seq = $2
  AND name IS NULL
  AND date_trunc('hour', created, 'UTC') = date_trunc('hour', now(), 'UTC');
