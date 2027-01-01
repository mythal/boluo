INSERT INTO avatar_emoji (
    binding_id,
    boluo_media_id,
    shape,
    png_hash,
    set_name,
    tg_file_id,
    custom_emoji_id,
    created_at
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
ON CONFLICT (binding_id, boluo_media_id, shape) DO UPDATE SET
    png_hash = excluded.png_hash,
    set_name = excluded.set_name,
    tg_file_id = excluded.tg_file_id,
    custom_emoji_id = excluded.custom_emoji_id
