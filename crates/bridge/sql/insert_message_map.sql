INSERT INTO message_map (
    binding_id,
    boluo_message_id,
    tg_message_id,
    tg_is_media,
    boluo_media_id,
    tg_format,
    tg_media_file_id,
    tg_media_kind,
    tg_reply_message_id,
    tg_reply_format,
    created_at
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
ON CONFLICT (binding_id, boluo_message_id) DO UPDATE SET
    tg_message_id = excluded.tg_message_id,
    tg_is_media = excluded.tg_is_media,
    boluo_media_id = excluded.boluo_media_id,
    tg_format = excluded.tg_format,
    tg_media_file_id = excluded.tg_media_file_id,
    tg_media_kind = excluded.tg_media_kind,
    tg_reply_message_id = excluded.tg_reply_message_id,
    tg_reply_format = excluded.tg_reply_format,
    created_at = excluded.created_at;
