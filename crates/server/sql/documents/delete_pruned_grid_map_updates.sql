DELETE FROM document_updates
WHERE document_id = $1
  AND seq <= $2;
