-- $1 and $2 are pairs of a document and its policy in the whole Space.
UPDATE documents document
SET access_policy = detached.access_policy::access_policy,
    access_channel_id = NULL,
    version = uuidv7(),
    modified = now()
FROM unnest($1::uuid[], $2::text[]) AS detached (document_id, access_policy)
WHERE document.id = detached.document_id
RETURNING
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
    document.modified;
