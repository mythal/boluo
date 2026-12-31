-- The policy, the channel and the content stay as they were, so that the note is
-- not lost for good. Unlike an archived one, users cannot restore it.
UPDATE documents
SET sealed_at = now(), modified = now(), version = uuidv7()
WHERE id = ANY ($1);
