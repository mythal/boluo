-- $4 and $5 are the documents which failed, with their head at that time.
SELECT head.document_id, head.head_seq, document.kind AS "kind!: DocumentKind"
FROM document_heads head
JOIN documents document ON document.id = head.document_id
WHERE head.head_seq > head.snapshot_seq
  AND (
      head.head_seq - head.snapshot_seq >= $1
      OR head.modified < now() - make_interval(secs => $2)
      OR head.snapshot_bytes + head.pending_bytes >= $3
  )
  AND NOT EXISTS (
      SELECT 1
      FROM unnest($4::uuid[], $5::bigint[]) AS failed (document_id, head_seq)
      WHERE failed.document_id = head.document_id
        AND failed.head_seq = head.head_seq
  )
ORDER BY head.modified
LIMIT $6;
