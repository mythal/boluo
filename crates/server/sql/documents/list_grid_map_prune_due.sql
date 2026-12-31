SELECT head.document_id
FROM document_heads head
JOIN documents doc ON doc.id = head.document_id
WHERE doc.kind = 'GridMap'
  AND head.snapshot_seq > head.first_replay_seq
  AND head.head_seq - head.first_replay_seq > $1;
