-- Moves unreferenced media to media_trash, or only counts them when $4 is true.
-- $1: days a new media is kept, so uploads can be referenced after they finish.
-- $2: days the media of a deleted message is kept.
-- $3: the most media to collect.
WITH candidates AS (
    SELECT
        m.id,
        m.size,
        EXISTS (
            SELECT 1 FROM deleted_messages d WHERE d.message ->> 'media_id' = m.id::text
        ) AS deleted_message
    FROM
        media m
    WHERE
        m.created < now() - make_interval(days => $1)
        AND NOT EXISTS (SELECT 1 FROM users u WHERE u.avatar_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM spaces s WHERE s.icon_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM assets a WHERE a.media_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM messages msg WHERE msg.media_id = m.id)
        AND NOT EXISTS (
            SELECT 1
            FROM deleted_messages d
            WHERE
                d.message ->> 'media_id' = m.id::text
                AND d.deleted_at > now() - make_interval(days => $2)
        )
    ORDER BY m.created
    LIMIT $3
),
moved AS (
    DELETE FROM media m
    USING candidates c
    WHERE m.id = c.id AND NOT $4
    RETURNING m.*
),
trashed AS (
    INSERT INTO media_trash (id, media)
    SELECT moved.id, to_jsonb(moved) FROM moved
    RETURNING id
)
SELECT
    (SELECT count(*) FROM candidates) AS "count!",
    (SELECT coalesce(sum(size), 0)::bigint FROM candidates) AS "bytes!",
    (SELECT count(*) FROM candidates WHERE deleted_message) AS "deleted_message_count!",
    (SELECT count(*) FROM trashed) AS "trashed!",
    (SELECT coalesce(array_agg(id), '{}') FROM (SELECT id FROM candidates LIMIT 5) s) AS "sample!";
