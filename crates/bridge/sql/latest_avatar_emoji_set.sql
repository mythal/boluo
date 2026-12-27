SELECT part, set_name, sticker_count
FROM avatar_emoji_set
WHERE binding_id = ?1
ORDER BY part DESC
LIMIT 1
