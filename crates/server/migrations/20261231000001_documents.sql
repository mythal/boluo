-- The notes tables and entries.reference_note_id are dropped in a later release:
-- a server from before this migration still queries them while a deploy rolls over.

CREATE TYPE document_kind AS ENUM ('Note', 'GridMap');

CREATE TABLE documents (
    id uuid NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    space_id uuid NOT NULL CONSTRAINT document_space REFERENCES spaces (id) ON DELETE CASCADE,
    kind document_kind NOT NULL,
    title text NOT NULL DEFAULT '',
    tags text[] NOT NULL DEFAULT '{}',
    keywords text[] NOT NULL DEFAULT '{}',
    creator_id uuid CONSTRAINT document_creator REFERENCES users (id) ON DELETE SET NULL,
    access_policy access_policy NOT NULL DEFAULT 'Secret',
    access_channel_id uuid CONSTRAINT document_access_channel REFERENCES channels (id),
    version uuid NOT NULL DEFAULT uuidv7(),
    archived_at timestamptz,
    sealed_at timestamptz,
    created timestamptz NOT NULL DEFAULT now(),
    modified timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT document_title_valid CHECK (length(title) <= 200),
    CONSTRAINT document_space_id_unique UNIQUE (space_id, id)
);

CREATE INDEX document_access_channel_index
    ON documents (access_channel_id)
    WHERE access_channel_id IS NOT NULL;

-- Kept apart from documents: the Space snapshot fingerprint tracks the row
-- versions of documents, which must not change on every content update.
CREATE TABLE document_heads (
    document_id uuid NOT NULL PRIMARY KEY
        CONSTRAINT document_head_document
        REFERENCES documents (id)
        ON DELETE CASCADE,
    head_seq bigint NOT NULL DEFAULT 0,
    -- Plain text of the content at snapshot_seq.
    text text NOT NULL DEFAULT '',
    snapshot_seq bigint NOT NULL DEFAULT 0,
    snapshot_bytes integer NOT NULL DEFAULT 0 CHECK (snapshot_bytes >= 0),
    -- Total payload size of the updates after snapshot_seq.
    pending_bytes integer NOT NULL DEFAULT 0 CHECK (pending_bytes >= 0),
    summary jsonb,
    -- The last update which moved coordinates or replaced the content.
    layout_seq bigint NOT NULL DEFAULT 0 CHECK (layout_seq >= 0),
    first_replay_seq bigint NOT NULL DEFAULT 1,
    replay_from_seq bigint,
    modified timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT document_head_seq_valid CHECK (
        snapshot_seq >= 0
        AND head_seq >= snapshot_seq
    ),
    CONSTRAINT document_head_replay_seq_valid CHECK (
        first_replay_seq >= 1
        AND (replay_from_seq IS NULL OR replay_from_seq >= first_replay_seq)
    )
);

CREATE INDEX document_head_snapshot_pending_index
    ON document_heads (modified)
    WHERE head_seq > snapshot_seq;

CREATE TABLE document_updates (
    document_id uuid NOT NULL
        CONSTRAINT document_update_document
        REFERENCES documents (id)
        ON DELETE CASCADE,
    seq bigint NOT NULL CHECK (seq > 0),
    submission_id uuid NOT NULL,
    author_id uuid CONSTRAINT document_update_author REFERENCES users (id) ON DELETE SET NULL,
    format integer NOT NULL CHECK (format > 0),
    payload bytea NOT NULL,
    created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, seq),
    CONSTRAINT document_update_submission_unique UNIQUE (document_id, submission_id)
);

-- Finds the old updates to clean up.
CREATE INDEX document_update_created_index
    ON document_updates (created);

CREATE TABLE document_snapshots (
    document_id uuid NOT NULL
        CONSTRAINT document_snapshot_document
        REFERENCES documents (id)
        ON DELETE CASCADE,
    seq bigint NOT NULL CHECK (seq >= 0),
    format integer NOT NULL CHECK (format > 0),
    state bytea NOT NULL,
    name text,
    named_by uuid CONSTRAINT document_snapshot_named_by REFERENCES users (id) ON DELETE SET NULL,
    created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (document_id, seq),
    CONSTRAINT document_snapshot_name_valid CHECK (
        length(name) BETWEEN 1 AND 100
    ),
    CONSTRAINT document_snapshot_named_by_valid CHECK (
        named_by IS NULL
        OR name IS NOT NULL
    )
);

-- Assets which the content currently uses, so that they cannot be deleted.
CREATE TABLE document_assets (
    -- Deleting a Space must remove these rows before document_asset_asset is
    -- checked. Cascading only through documents would be too late.
    space_id uuid NOT NULL
        CONSTRAINT document_asset_space
        REFERENCES spaces (id)
        ON DELETE CASCADE,
    document_id uuid NOT NULL,
    asset_id uuid NOT NULL,
    PRIMARY KEY (document_id, asset_id),
    CONSTRAINT document_asset_document
        FOREIGN KEY (space_id, document_id)
        REFERENCES documents (space_id, id)
        ON DELETE CASCADE,
    CONSTRAINT document_asset_asset
        FOREIGN KEY (space_id, asset_id)
        REFERENCES assets (space_id, id)
        ON DELETE NO ACTION
);

CREATE INDEX document_asset_asset_index
    ON document_assets (space_id, asset_id);

-- Assets which named versions use, so that they cannot be deleted while kept.
CREATE TABLE document_snapshot_assets (
    -- Deleting a Space must remove these rows before document_snapshot_asset_asset
    -- is checked. Cascading through documents and document_snapshots would be too late.
    space_id uuid NOT NULL
        CONSTRAINT document_snapshot_asset_space
        REFERENCES spaces (id)
        ON DELETE CASCADE,
    document_id uuid NOT NULL,
    seq bigint NOT NULL,
    asset_id uuid NOT NULL,
    PRIMARY KEY (document_id, seq, asset_id),
    CONSTRAINT document_snapshot_asset_document
        FOREIGN KEY (space_id, document_id)
        REFERENCES documents (space_id, id)
        ON DELETE CASCADE,
    CONSTRAINT document_snapshot_asset_snapshot
        FOREIGN KEY (document_id, seq)
        REFERENCES document_snapshots (document_id, seq)
        ON DELETE CASCADE,
    CONSTRAINT document_snapshot_asset_asset
        FOREIGN KEY (space_id, asset_id)
        REFERENCES assets (space_id, id)
        ON DELETE NO ACTION
);

CREATE INDEX document_snapshot_asset_asset_index
    ON document_snapshot_assets (space_id, asset_id);

ALTER TABLE entries
    ADD COLUMN reference_document_id uuid
        CONSTRAINT entry_reference_document
        REFERENCES documents (id)
        ON DELETE SET NULL;

CREATE INDEX entry_reference_document_index
    ON entries (reference_document_id)
    WHERE reference_document_id IS NOT NULL;
