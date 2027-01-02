UPDATE message_map
SET tg_reply_message_id = ?3,
    tg_reply_format = ?4
WHERE binding_id = ?1 AND boluo_message_id = ?2;
