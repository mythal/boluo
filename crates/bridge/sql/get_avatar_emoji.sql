SELECT custom_emoji_id
FROM avatar_emoji
WHERE binding_id = ?1
  AND boluo_media_id = ?2
  AND shape = ?3
