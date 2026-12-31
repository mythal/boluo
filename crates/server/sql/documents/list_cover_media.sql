SELECT
    asset.space_id,
    asset.id,
    asset.media_id
FROM assets asset
JOIN media ON media.id = asset.media_id
WHERE asset.id = ANY($1)
  AND media.mime_type LIKE 'image/%';
