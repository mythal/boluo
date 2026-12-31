INSERT INTO document_snapshots (document_id, seq, format, state)
SELECT id, $2, $3, $4
FROM documents
WHERE id = $1
ON CONFLICT (document_id, seq) DO NOTHING;
