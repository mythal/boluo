-- Whoever gave the name may change it, but not anyone else.
UPDATE document_snapshots
SET name = $3,
    named_by = $4
WHERE document_id = $1
  AND seq = $2
  AND (name IS NULL OR named_by = $4)
RETURNING seq, created, name, named_by;
