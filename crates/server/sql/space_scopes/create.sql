WITH inserted_scope AS (
    INSERT INTO scopes (id, space_id, kind, owner_id, access_policy)
    VALUES ($1, $2, 'Space', NULL, ($4::text)::access_policy)
    RETURNING *
),
binding AS (
    INSERT INTO space_scopes (space_id, scope_id, purpose)
    SELECT space_id, id, $3
    FROM inserted_scope
)
SELECT
    id,
    space_id,
    kind AS "kind!: ScopeKind",
    owner_id,
    access_policy AS "access_policy!: AccessPolicy",
    access_channel_id,
    version,
    created,
    modified
FROM inserted_scope;
