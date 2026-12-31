SELECT seq, format, state
FROM document_snapshots
WHERE document_id = $1
  AND seq <= $2
ORDER BY seq DESC
LIMIT 1;
