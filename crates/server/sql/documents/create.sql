WITH created_document AS (
    INSERT INTO documents (
        id,
        space_id,
        kind,
        title,
        tags,
        keywords,
        creator_id,
        access_policy,
        access_channel_id
    )
    VALUES (
        $1,
        $2,
        ($3::text)::document_kind,
        $4,
        $5,
        $6,
        $7,
        ($8::text)::access_policy,
        $9
    )
    RETURNING id
)
INSERT INTO document_heads (document_id)
SELECT id
FROM created_document;
