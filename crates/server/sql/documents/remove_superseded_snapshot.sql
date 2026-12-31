-- What cleanup_snapshots.sql would do within the hour, for a snapshot which
-- was just followed by another one.
DELETE FROM document_snapshots old_snapshot
USING document_heads head, documents doc
WHERE old_snapshot.document_id = $1
  AND old_snapshot.seq = $2
  AND head.document_id = old_snapshot.document_id
  AND doc.id = old_snapshot.document_id
  AND old_snapshot.name IS NULL
  AND date_trunc('hour', old_snapshot.created, 'UTC') = date_trunc('hour', now(), 'UTC')
  AND NOT (
      doc.kind = 'GridMap'
      AND (
          old_snapshot.seq = head.first_replay_seq
          OR (head.replay_from_seq IS NOT NULL AND old_snapshot.seq = head.replay_from_seq)
          OR (
              old_snapshot.seq >= head.first_replay_seq
              AND old_snapshot.seq % $3::bigint = 0
          )
      )
  );
