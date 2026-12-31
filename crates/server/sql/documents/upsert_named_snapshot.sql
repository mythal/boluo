-- Stores or names the snapshot at $2. Whoever gave the name may change it,
-- but not anyone else.
INSERT INTO document_snapshots (document_id, seq, format, state, name, named_by)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (document_id, seq) DO UPDATE
SET name = EXCLUDED.name,
    named_by = EXCLUDED.named_by
WHERE document_snapshots.name IS NULL
   OR document_snapshots.named_by = EXCLUDED.named_by
RETURNING seq, created, name, named_by;
