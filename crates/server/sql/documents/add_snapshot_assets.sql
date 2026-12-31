-- Skips the ids which are not Assets of the Space. The lock makes sure that
-- none of the others is deleted before the reference is stored.
WITH used AS (
    SELECT asset.space_id, document.id AS document_id, asset.id AS asset_id
    FROM documents document
    JOIN assets asset ON asset.space_id = document.space_id
    WHERE document.id = $1
      AND asset.id = ANY ($3)
    FOR KEY SHARE OF asset
)
INSERT INTO document_snapshot_assets (space_id, document_id, seq, asset_id)
SELECT space_id, document_id, $2, asset_id
FROM used
ON CONFLICT (document_id, seq, asset_id) DO NOTHING;
