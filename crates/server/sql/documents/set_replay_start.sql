UPDATE document_heads
SET replay_from_seq = $2
WHERE document_id = $1
  AND ($2::bigint IS NULL OR $2 >= first_replay_seq)
RETURNING first_replay_seq, replay_from_seq;
