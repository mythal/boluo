SELECT head_seq, snapshot_seq, first_replay_seq
FROM document_heads
WHERE document_id = $1;
