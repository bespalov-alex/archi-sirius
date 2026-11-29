CREATE TABLE IF NOT EXISTS studio_project_metadata (
    project_id text PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
    description text NOT NULL DEFAULT ''
);

CREATE OR REPLACE FUNCTION studio_touch_project() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id text;
BEGIN
    IF TG_TABLE_NAME = 'studio_project_documents' THEN
        owner_id := COALESCE(NEW.id, OLD.id)::text;
    ELSIF TG_TABLE_NAME IN ('project_image','project_semantic_data','project_style_customization','nature') THEN
        owner_id := COALESCE(NEW.project_id, OLD.project_id);
    ELSE
        SELECT project_id INTO owner_id FROM project_semantic_data
          WHERE semantic_data_id = COALESCE(NEW.semantic_data_id, OLD.semantic_data_id) LIMIT 1;
    END IF;
    UPDATE project SET last_modified_on = greatest(clock_timestamp(),last_modified_on + interval '1 microsecond') WHERE id=owner_id;
    RETURN NULL;
END $$;

DO $$
DECLARE table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['document','representation_metadata','representation_content','project_image',
        'project_semantic_data','project_style_customization','nature','studio_project_documents'] LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER studio_project_changed AFTER INSERT OR UPDATE OR DELETE ON %I
                        FOR EACH ROW EXECUTE FUNCTION studio_touch_project()',table_name);
    END LOOP;
END $$;

-- Recover the latest timestamps available in projects written before the Vault existed.
WITH history AS (
    SELECT ps.project_id, greatest(max(ps.last_modified_on),max(d.last_modified_on),max(r.last_modified_on)) AS modified
    FROM project_semantic_data ps
    LEFT JOIN LATERAL (SELECT max(last_modified_on) AS last_modified_on FROM document WHERE semantic_data_id=ps.semantic_data_id) d ON true
    LEFT JOIN LATERAL (SELECT max(last_modified_on) AS last_modified_on FROM representation_content WHERE semantic_data_id=ps.semantic_data_id) r ON true
    GROUP BY ps.project_id
)
UPDATE project p SET last_modified_on=h.modified FROM history h WHERE p.id=h.project_id AND p.last_modified_on < h.modified;
