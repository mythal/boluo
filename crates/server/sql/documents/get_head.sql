SELECT head_seq, snapshot_seq, layout_seq
FROM document_heads
WHERE document_id = $1;
