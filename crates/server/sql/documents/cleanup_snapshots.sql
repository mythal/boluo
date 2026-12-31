-- Keeps the latest snapshot, the named ones, the last one of each hour for $1
-- hours and the last one of each day for $2 days.
WITH ranked AS (
    SELECT
        document_id,
        seq,
        created,
        max(seq) OVER (
            PARTITION BY document_id, date_trunc('hour', created, 'UTC')
        ) AS last_of_hour,
        max(seq) OVER (
            PARTITION BY document_id, date_trunc('day', created, 'UTC')
        ) AS last_of_day
    FROM document_snapshots
)
DELETE FROM document_snapshots old_snapshot
USING ranked, document_heads head
WHERE ranked.document_id = old_snapshot.document_id
  AND ranked.seq = old_snapshot.seq
  AND head.document_id = old_snapshot.document_id
  AND old_snapshot.seq < head.snapshot_seq
  AND old_snapshot.name IS NULL
  AND NOT (
      ranked.seq = ranked.last_of_hour
      AND ranked.created >= now() - make_interval(hours => $1)
  )
  AND NOT (
      ranked.seq = ranked.last_of_day
      AND ranked.created >= now() - make_interval(days => $2)
  );
