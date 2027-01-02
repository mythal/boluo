UPDATE
    messages msg
SET
    indent = $3,
    rev = rev + 1
FROM
    channels ch
    INNER JOIN channel_members cm ON cm.channel_id = ch.id
        AND cm.user_id = $4
        AND cm.is_joined
    INNER JOIN space_members sm ON sm.space_id = ch.space_id
        AND sm.user_id = $4
WHERE
    msg.id = $1
    AND msg.channel_id = $2
    AND ch.id = msg.channel_id
    AND ch.deleted = FALSE
    AND (ch.is_document OR cm.is_master OR msg.sender_id = $4)
RETURNING
    msg AS "message!: Message",
    ch.space_id AS "space_id!";
