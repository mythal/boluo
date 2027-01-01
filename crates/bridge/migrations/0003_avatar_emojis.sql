CREATE TABLE avatar_emoji_set (
    binding_id INTEGER NOT NULL REFERENCES binding(id) ON DELETE CASCADE,
    part INTEGER NOT NULL CHECK (part >= 1),
    set_name TEXT NOT NULL,
    sticker_count INTEGER NOT NULL CHECK (sticker_count >= 0),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (binding_id, part),
    UNIQUE (set_name)
) STRICT, WITHOUT ROWID;

CREATE TABLE avatar_emoji (
    binding_id INTEGER NOT NULL REFERENCES binding(id) ON DELETE CASCADE,
    boluo_media_id TEXT NOT NULL,
    shape TEXT NOT NULL CHECK (shape IN ('circle', 'rounded')),
    png_hash TEXT NOT NULL,
    set_name TEXT NOT NULL,
    tg_file_id TEXT NOT NULL,
    custom_emoji_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (binding_id, boluo_media_id, shape)
) STRICT, WITHOUT ROWID;

CREATE INDEX avatar_emoji_binding_hash ON avatar_emoji (binding_id, png_hash);
