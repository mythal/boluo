SELECT
    msg AS "message!: Message",
    (cm.is_master IS TRUE) AS "reader_is_master!"
FROM
    messages msg
    LEFT JOIN channel_members cm ON cm.channel_id = msg.channel_id
        AND cm.user_id = $2
WHERE
    msg.id = $1
LIMIT 1;

