-- no-transaction
CREATE INDEX CONCURRENTLY deleted_message_media_index ON deleted_messages ((message ->> 'media_id'))
WHERE message ->> 'media_id' IS NOT NULL;
