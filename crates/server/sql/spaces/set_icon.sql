WITH updated_space AS (
    UPDATE spaces
    SET icon_id = $2
    WHERE id = $1
    RETURNING *
)
SELECT
    updated_space AS "space!: SpaceRecord",
    COALESCE(activity.latest_activity, updated_space.created) AS "latest_activity!"
FROM updated_space
LEFT JOIN space_activity activity ON activity.space_id = updated_space.id;
