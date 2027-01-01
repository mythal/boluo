SELECT set_name, tg_file_id, custom_emoji_id
FROM avatar_emoji
WHERE binding_id = ?1
  AND png_hash = ?2
LIMIT 1
