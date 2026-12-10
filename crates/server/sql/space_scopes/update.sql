UPDATE scopes scope
SET access_policy = ($4::text)::access_policy,
    version = uuidv7(),
    modified = now()
FROM space_scopes binding
WHERE binding.space_id = $1
  AND binding.scope_id = $2
  AND scope.space_id = binding.space_id
  AND scope.id = binding.scope_id
  AND scope.version = $3
RETURNING
    binding.purpose,
    scope.id,
    scope.space_id,
    scope.kind AS "kind!: ScopeKind",
    scope.owner_id,
    scope.access_policy AS "access_policy!: AccessPolicy",
    scope.access_channel_id,
    scope.version,
    scope.created,
    scope.modified;
