SELECT EXISTS (
    SELECT 1
    FROM document_snapshots
    WHERE document_id = $1
      AND seq = $2
) AS "exists!";
