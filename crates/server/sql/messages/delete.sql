-- Nothing selects from `archived`; a data-modifying CTE runs regardless.
WITH removed AS (
    DELETE FROM messages
    WHERE id = $1
    RETURNING
        messages AS message
),
archived AS (
INSERT INTO deleted_messages (id, channel_id, deleted_by, message)
    SELECT
        (removed.message).id,
        (removed.message).channel_id,
        $2,
        to_jsonb(removed.message)
    FROM
        removed
)
SELECT
    removed.message AS "message!: Message",
    EXISTS (
        SELECT 1 FROM channel_members cm
        WHERE cm.channel_id = (removed.message).channel_id
            AND cm.user_id = $2
            AND cm.is_master IS TRUE
    ) AS "reader_is_master!"
FROM
    removed;
