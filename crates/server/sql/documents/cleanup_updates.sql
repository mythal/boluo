-- Only ever removes the oldest updates of a document, never one in the middle.
-- Grid maps keep theirs, since replaying the timeline needs them.
-- created does not strictly follow seq, so it alone cannot tell where to stop.
WITH expired AS (
    SELECT DISTINCT old_update.document_id
    FROM document_updates old_update
    JOIN document_heads head ON head.document_id = old_update.document_id
    JOIN documents doc ON doc.id = old_update.document_id
    WHERE doc.kind = 'Note'
      AND old_update.created < now() - make_interval(days => $1)
      AND old_update.seq <= head.snapshot_seq
), removable AS (
    SELECT
        head.document_id,
        LEAST(
            head.snapshot_seq,
            (
                SELECT min(recent.seq) - 1
                FROM document_updates recent
                WHERE recent.document_id = head.document_id
                  AND recent.created >= now() - make_interval(days => $1)
            )
        ) AS last_seq
    FROM expired
    JOIN document_heads head ON head.document_id = expired.document_id
)
DELETE FROM document_updates old_update
USING removable
WHERE old_update.document_id = removable.document_id
  AND old_update.seq <= removable.last_seq;
