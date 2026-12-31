SELECT seq
FROM document_updates
WHERE document_id = $1
  AND submission_id = $2;
