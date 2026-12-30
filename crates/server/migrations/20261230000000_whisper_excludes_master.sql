ALTER TABLE messages
    ADD COLUMN whisper_excludes_master boolean NOT NULL DEFAULT FALSE;
