UPDATE document_heads
SET first_replay_seq = $2
WHERE document_id = $1;
