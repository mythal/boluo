DROP INDEX scope_one_space_scope;

CREATE TABLE space_scopes (
    space_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    purpose text NOT NULL,
    PRIMARY KEY (space_id, purpose),
    CONSTRAINT space_scope_scope_unique UNIQUE (scope_id),
    CONSTRAINT space_scope_space FOREIGN KEY (space_id) REFERENCES spaces (id) ON DELETE CASCADE,
    CONSTRAINT space_scope_scope FOREIGN KEY (space_id, scope_id)
        REFERENCES scopes (space_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT space_scope_purpose_valid CHECK (
        purpose <> 'main'
        AND length(purpose) <= 64
        AND purpose ~ '^[a-z][a-z0-9_-]*$'
    )
);
