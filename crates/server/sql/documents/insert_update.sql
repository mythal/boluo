WITH inserted AS (
    INSERT INTO document_updates (document_id, seq, submission_id, author_id, format, payload)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING document_id, seq, octet_length(payload) AS bytes
)
UPDATE document_heads head
SET head_seq = inserted.seq,
    pending_bytes = head.pending_bytes + inserted.bytes,
    modified = now()
FROM inserted
WHERE head.document_id = inserted.document_id;
