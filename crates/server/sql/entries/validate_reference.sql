SELECT EXISTS(
    SELECT 1
    FROM scopes scope
    JOIN documents document ON document.space_id = scope.space_id
    WHERE scope.id = $1
      AND document.id = $2
      AND document.sealed_at IS NULL
) AS "reference_valid!";
