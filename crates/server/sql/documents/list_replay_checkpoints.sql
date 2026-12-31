SELECT seq, created, name, named_by
FROM document_snapshots
WHERE document_id = $1
  AND seq >= $2
ORDER BY seq ASC;
