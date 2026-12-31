INSERT INTO document_snapshots (document_id, seq, format, state, created)
SELECT id, $2, $3, $4, COALESCE($5, now())
FROM documents
WHERE id = $1
ON CONFLICT (document_id, seq) DO NOTHING;
