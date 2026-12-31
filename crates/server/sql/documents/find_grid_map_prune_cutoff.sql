SELECT COALESCE(
    (
        SELECT min(seq)
        FROM document_snapshots
        WHERE document_id = $1
          AND seq >= $2
          AND seq <= $3
    ),
    $3
) AS "cutoff_seq!";
