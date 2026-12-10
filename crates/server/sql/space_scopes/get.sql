SELECT
    binding.purpose,
    scope.id,
    scope.space_id,
    scope.kind AS "kind!: ScopeKind",
    scope.owner_id,
    scope.access_policy AS "access_policy!: AccessPolicy",
    scope.access_channel_id,
    scope.version,
    scope.created,
    scope.modified
FROM space_scopes binding
JOIN scopes scope ON scope.space_id = binding.space_id AND scope.id = binding.scope_id
WHERE binding.space_id = $1 AND binding.scope_id = $2;
