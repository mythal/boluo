ALTER TABLE message_map
    ADD COLUMN tg_format TEXT NOT NULL DEFAULT 'text'
    CHECK (tg_format IN ('text', 'rich', 'legacy_media'));

ALTER TABLE message_map
    ADD COLUMN tg_media_file_id TEXT;

ALTER TABLE message_map
    ADD COLUMN tg_media_kind TEXT
    CHECK (tg_media_kind IN ('photo', 'document'));

ALTER TABLE message_map
    ADD COLUMN tg_reply_message_id INTEGER;

ALTER TABLE message_map
    ADD COLUMN tg_reply_format TEXT
    CHECK (tg_reply_format IN ('text', 'rich'));

UPDATE message_map
SET tg_format = 'legacy_media'
WHERE tg_is_media = 1;
