CREATE TABLE IF NOT EXISTS studio_project_metadata (
    project_id text PRIMARY KEY REFERENCES project(id) ON DELETE CASCADE,
    description text NOT NULL DEFAULT '',
    upload_id uuid UNIQUE,
    uploading boolean NOT NULL DEFAULT false,
    upload_digest text
);

CREATE OR REPLACE FUNCTION studio_touch_project() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id text;
BEGIN
    IF TG_TABLE_NAME = 'studio_space_library' THEN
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
        'project_semantic_data','project_style_customization','nature','studio_space_library'] LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER studio_project_changed AFTER INSERT OR UPDATE OR DELETE ON %I
                        FOR EACH ROW EXECUTE FUNCTION studio_touch_project()',table_name);
    END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS studio_repository (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    id uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO studio_repository(singleton) VALUES(true) ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS studio_project_name_unique ON project(lower(trim(name)));
