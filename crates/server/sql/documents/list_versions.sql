SELECT seq, created, name, named_by
FROM document_snapshots
WHERE document_id = $1
ORDER BY seq DESC;
