DELETE FROM document_snapshots
WHERE document_id = $1
  AND seq < $2
  AND name IS NULL;
