SELECT seq, submission_id, author_id, format, payload
FROM document_updates
WHERE document_id = $1
  AND seq > $2
  AND seq <= $3
ORDER BY seq;
