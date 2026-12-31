-- $1 and $2 are pairs of a document and a user. Holds the policies and any rows
-- which grant these users access until the transaction ends.
-- The documents are locked first, in their own CTE: after waiting for a change of
-- the access channel, the members of the new one have to be looked up.
WITH doc AS (
    SELECT document.id, asked.user_id, document.space_id, document.creator_id,
           document.access_policy, document.access_channel_id, document.archived_at
    FROM documents document
    JOIN unnest($1::uuid[], $2::uuid[]) AS asked (document_id, user_id)
        ON asked.document_id = document.id
    WHERE document.sealed_at IS NULL
    FOR SHARE OF document
), member AS (
    SELECT doc.id, sm.is_admin, sm.is_game_master
    FROM space_members sm
    JOIN doc ON doc.space_id = sm.space_id AND doc.user_id = sm.user_id
    FOR SHARE OF sm
), channel AS (
    SELECT doc.id, c.is_public
    FROM channels c
    JOIN doc ON doc.access_channel_id = c.id AND c.space_id = doc.space_id
    WHERE NOT c.deleted
    FOR SHARE OF c
), channel_member AS (
    SELECT doc.id, cm.is_master
    FROM channel_members cm
    JOIN doc ON doc.access_channel_id = cm.channel_id AND doc.user_id = cm.user_id
    WHERE cm.is_joined
    FOR SHARE OF cm
)
SELECT doc.id AS "document_id!", doc.creator_id AS "creator_id?",
       doc.access_policy AS "policy!: AccessPolicy",
       doc.archived_at IS NOT NULL AS "archived!",
       s.is_public AS "space_is_public!",
       s.allow_spectator AS "space_allow_spectator!",
       s.owner_id = doc.user_id AS "is_space_owner!",
       member.id IS NOT NULL AS "is_space_member!",
       coalesce(member.is_admin, false) AS "is_space_admin!",
       coalesce(member.is_game_master, false) AS "is_space_game_master!",
       channel.is_public AS "channel_is_public?",
       channel_member.id IS NOT NULL AS "is_channel_member!",
       coalesce(channel_member.is_master, false) AS "is_channel_master!"
FROM doc
JOIN spaces s ON s.id = doc.space_id
LEFT JOIN member ON member.id = doc.id
LEFT JOIN channel ON channel.id = doc.id
LEFT JOIN channel_member ON channel_member.id = doc.id
WHERE doc.access_channel_id IS NULL OR channel.id IS NOT NULL
FOR SHARE OF s;
