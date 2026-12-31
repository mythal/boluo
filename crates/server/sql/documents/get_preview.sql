SELECT
    left(text, 2000) AS "text!",
    snapshot_seq,
    head_seq > snapshot_seq AS "is_stale!"
FROM document_heads
WHERE document_id = $1;
