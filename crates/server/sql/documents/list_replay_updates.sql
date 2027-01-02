SELECT seq, author_id, format, payload, created
FROM document_updates
WHERE document_id = $1
  AND seq > $2
ORDER BY seq ASC
LIMIT $3;
