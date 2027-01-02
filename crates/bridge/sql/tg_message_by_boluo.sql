SELECT tg_message_id, tg_format, tg_media_file_id, tg_media_kind, tg_reply_message_id
FROM message_map
WHERE binding_id = ?1 AND boluo_message_id = ?2;
