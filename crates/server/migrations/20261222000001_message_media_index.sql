-- no-transaction
CREATE INDEX CONCURRENTLY message_media_index ON messages (media_id) WHERE media_id IS NOT NULL;
