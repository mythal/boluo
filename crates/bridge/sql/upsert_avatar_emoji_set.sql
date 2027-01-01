INSERT INTO avatar_emoji_set (binding_id, part, set_name, sticker_count, created_at)
VALUES (?1, ?2, ?3, ?4, ?5)
ON CONFLICT (binding_id, part) DO UPDATE SET
    set_name = excluded.set_name,
    sticker_count = excluded.sticker_count
