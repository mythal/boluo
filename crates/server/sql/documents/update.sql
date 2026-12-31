UPDATE documents
SET title = $2,
    tags = $3,
    keywords = $4,
    access_policy = ($5::text)::access_policy,
    access_channel_id = $6,
    archived_at = $7,
    version = uuidv7(),
    modified = now()
WHERE id = $1;
