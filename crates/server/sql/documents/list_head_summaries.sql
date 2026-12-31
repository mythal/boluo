SELECT
    document_id,
    modified,
    left(text, 2000) AS "preview_text!",
    summary
FROM document_heads
WHERE document_id = ANY($1);
