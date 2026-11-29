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

CREATE TABLE IF NOT EXISTS studio_repository (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    id uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO studio_repository(singleton) VALUES(true) ON CONFLICT DO NOTHING;
ALTER TABLE studio_project_metadata ADD COLUMN IF NOT EXISTS upload_id uuid UNIQUE;
ALTER TABLE studio_project_metadata ADD COLUMN IF NOT EXISTS uploading boolean NOT NULL DEFAULT false;
ALTER TABLE studio_project_metadata ADD COLUMN IF NOT EXISTS upload_digest text;

-- Preserve every legacy project and its identity when introducing unique names.
DO $$
DECLARE p record; candidate text; suffix integer;
BEGIN
    IF to_regclass('studio_project_name_unique') IS NULL THEN
        LOCK TABLE project IN SHARE ROW EXCLUSIVE MODE;
        FOR p IN SELECT * FROM (
            SELECT id,name,row_number() OVER(PARTITION BY lower(trim(name)) ORDER BY id) AS n FROM project
        ) old WHERE n>1 ORDER BY id LOOP
            suffix:=p.n;
            LOOP
                candidate:=left(p.name,235)||' ('||suffix||')';
                EXIT WHEN NOT EXISTS(SELECT 1 FROM project WHERE lower(trim(name))=lower(trim(candidate)));
                suffix:=suffix+1;
            END LOOP;
            UPDATE project SET name=candidate,last_modified_on=clock_timestamp() WHERE id=p.id;
        END LOOP;
        CREATE UNIQUE INDEX IF NOT EXISTS studio_project_name_unique ON project(lower(trim(name)));
    END IF;
END $$;

-- The independent systems catalog was retired in 0.14. Project records are separate.
DROP TABLE IF EXISTS studio_system_catalog;
