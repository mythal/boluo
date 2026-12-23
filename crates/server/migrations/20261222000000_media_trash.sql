-- Media removed by the garbage collector. The object stays in storage until
-- the row is purged, so a wrongly collected media can be restored.
CREATE TABLE media_trash (
    id uuid PRIMARY KEY,
    media jsonb NOT NULL,
    trashed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX media_trash_trashed_at_index ON media_trash (trashed_at);

-- Deleting media checks these foreign keys row by row.
CREATE INDEX asset_media_index ON assets (media_id);
CREATE INDEX user_avatar_index ON users (avatar_id) WHERE avatar_id IS NOT NULL;
