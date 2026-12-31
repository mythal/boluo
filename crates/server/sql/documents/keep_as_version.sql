-- Stores the snapshot at $2 under a name, so that the cleanup keeps it. One which already has a
-- name keeps that.
INSERT INTO document_snapshots (document_id, seq, format, state, name, named_by)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (document_id, seq) DO UPDATE
SET name = EXCLUDED.name,
    named_by = EXCLUDED.named_by
WHERE document_snapshots.name IS NULL;
