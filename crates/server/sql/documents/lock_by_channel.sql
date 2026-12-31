SELECT
    document.id,
    document.space_id,
    document.kind AS "kind!: DocumentKind",
    document.title AS "title!: CompactString",
    document.tags AS "tags!: Vec<CompactString>",
    document.keywords AS "keywords!: Vec<CompactString>",
    document.creator_id,
    document.access_policy AS "access_policy!: AccessPolicy",
    document.access_channel_id,
    document.version,
    document.archived_at,
    document.created,
    document.modified
FROM documents document
WHERE document.sealed_at IS NULL
  AND document.space_id = $1
  AND document.access_channel_id = $2
ORDER BY document.id
FOR NO KEY UPDATE;
