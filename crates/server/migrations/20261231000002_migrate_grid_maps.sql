-- The constraints come before the copy: they lock the tables until the migration commits, so an
-- older server cannot save an edit that the copy misses. NOT VALID keeps the old rows as a backup.

ALTER TABLE entry_components
    ADD CONSTRAINT entry_component_not_grid_map
    CHECK (component_type <> 'experimental/grid-map') NOT VALID;

ALTER TABLE entry_components_json
    ADD CONSTRAINT entry_component_json_not_grid_map
    CHECK (component_type <> 'experimental/grid-map') NOT VALID;

WITH legacy_maps AS (
    SELECT
        e.id AS document_id,
        sc.space_id,
        left(btrim(e.display_name), 200) AS title,
        e.tags,
        COALESCE(sc.owner_id, sp.owner_id) AS creator_id,
        sc.access_policy,
        sc.access_channel_id,
        e.created,
        GREATEST(e.modified, ec.modified) AS modified,
        convert_to(ecj.data::text, 'UTF8') AS state,
        CASE
            WHEN jsonb_typeof(ecj.data) = 'object'
                AND ecj.data->>'grid' IN ('square', 'hex', 'flat-hex')
                AND ecj.data->>'width' ~ '^([1-9][0-9]?|100)$'
                AND ecj.data->>'height' ~ '^([1-9][0-9]?|100)$'
            THEN jsonb_build_object(
                'grid', ecj.data->>'grid',
                'width', (ecj.data->>'width')::integer,
                'height', (ecj.data->>'height')::integer
            )
            ELSE NULL
        END AS summary
    FROM entry_components_json ecj
    JOIN entry_components ec
        ON ec.entry_id = ecj.entry_id
        AND ec.component_type = ecj.component_type
    JOIN entries e ON e.id = ec.entry_id
    JOIN scopes sc ON sc.id = e.scope_id
    JOIN spaces sp ON sp.id = sc.space_id
    WHERE ecj.component_type = 'experimental/grid-map'
),
inserted_documents AS (
    INSERT INTO documents (
        id,
        space_id,
        kind,
        title,
        tags,
        keywords,
        creator_id,
        access_policy,
        access_channel_id,
        created,
        modified
    )
    SELECT
        document_id,
        space_id,
        'GridMap',
        title,
        tags,
        '{}',
        creator_id,
        access_policy,
        access_channel_id,
        created,
        modified
    FROM legacy_maps
),
inserted_heads AS (
    INSERT INTO document_heads (
        document_id,
        head_seq,
        text,
        snapshot_seq,
        snapshot_bytes,
        pending_bytes,
        summary,
        layout_seq,
        first_replay_seq,
        modified
    )
    SELECT
        m.document_id,
        1,
        '',
        1,
        octet_length(m.state),
        0,
        m.summary,
        0,
        1,
        m.modified
    FROM legacy_maps m
)
INSERT INTO document_snapshots (
    document_id,
    seq,
    format,
    state,
    created
)
SELECT
    m.document_id,
    1,
    1,
    m.state,
    m.modified
FROM legacy_maps m;
