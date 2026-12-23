SELECT id FROM media_trash
WHERE trashed_at < now() - make_interval(days => $1)
ORDER BY trashed_at
LIMIT $2;
