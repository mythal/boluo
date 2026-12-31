-- Requires the lock on the head, so that no update is added in between.
UPDATE document_heads
SET snapshot_seq = $2,
    snapshot_bytes = $3,
    pending_bytes = (
        SELECT COALESCE(sum(octet_length(payload)), 0)
        FROM document_updates
        WHERE document_id = $1
          AND seq > $2
    ),
    text = $4,
    summary = COALESCE($5, summary),
    layout_seq = CASE WHEN $6 THEN $2 ELSE layout_seq END
WHERE document_id = $1;
