ALTER TABLE spaces
    ADD COLUMN icon_id uuid,
    ADD CONSTRAINT space_icon FOREIGN KEY (icon_id) REFERENCES media (id) ON DELETE SET NULL;

-- Deleting media checks this foreign key row by row.
CREATE INDEX space_icon_index ON spaces (icon_id) WHERE icon_id IS NOT NULL;
