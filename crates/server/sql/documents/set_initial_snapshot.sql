UPDATE document_heads
SET head_seq = 1,
    snapshot_seq = 1,
    snapshot_bytes = $2,
    pending_bytes = 0,
    summary = $3,
    first_replay_seq = 1,
    replay_from_seq = NULL
WHERE document_id = $1;
