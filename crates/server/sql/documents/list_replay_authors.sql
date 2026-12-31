SELECT id, nickname
FROM users
WHERE id IN (
    SELECT author_id
    FROM document_updates
    WHERE document_id = $1
      AND seq > $2
      AND author_id IS NOT NULL
    UNION
    SELECT named_by
    FROM document_snapshots
    WHERE document_id = $1
      AND seq >= $2
      AND named_by IS NOT NULL
);
