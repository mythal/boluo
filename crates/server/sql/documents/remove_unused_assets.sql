DELETE FROM document_assets
WHERE document_id = $1
  AND asset_id <> ALL ($2);
