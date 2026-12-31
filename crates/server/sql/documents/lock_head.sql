SELECT head_seq, snapshot_seq, snapshot_bytes, pending_bytes, first_replay_seq
FROM document_heads
WHERE document_id = $1
FOR UPDATE;
