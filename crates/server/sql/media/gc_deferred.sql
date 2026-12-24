UPDATE media_trash SET trashed_at = now() WHERE id = ANY($1);
