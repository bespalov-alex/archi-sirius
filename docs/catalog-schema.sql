-- PostgreSQL 17 prototype. Run in an empty schema.
CREATE TABLE model (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    revision bigint NOT NULL DEFAULT 0
);

CREATE TABLE vocabulary (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    namespace text NOT NULL,
    version text NOT NULL,
    UNIQUE (namespace, version)
);

CREATE TABLE object_type (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vocabulary_id uuid NOT NULL REFERENCES vocabulary,
    code text NOT NULL,
    category text NOT NULL CHECK (category IN ('entity', 'relation')),
    attribute_schema jsonb NOT NULL DEFAULT '{}',
    UNIQUE (vocabulary_id, code),
    UNIQUE (id, category)
);

CREATE TABLE relation_rule (
    relation_type uuid NOT NULL,
    category text NOT NULL DEFAULT 'relation' CHECK (category = 'relation'),
    source_type uuid NOT NULL REFERENCES object_type,
    target_type uuid NOT NULL REFERENCES object_type,
    PRIMARY KEY (relation_type, source_type, target_type),
    FOREIGN KEY (relation_type, category) REFERENCES object_type (id, category)
);

CREATE TABLE model_object (
    model_id uuid NOT NULL REFERENCES model,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    type_id uuid NOT NULL,
    category text NOT NULL,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    attributes jsonb NOT NULL DEFAULT '{}',
    revision bigint NOT NULL DEFAULT 0,
    source_id uuid,
    target_id uuid,
    PRIMARY KEY (model_id, id),
    FOREIGN KEY (type_id, category) REFERENCES object_type (id, category),
    FOREIGN KEY (model_id, source_id) REFERENCES model_object DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (model_id, target_id) REFERENCES model_object DEFERRABLE INITIALLY DEFERRED,
    CHECK ((category = 'relation' AND source_id IS NOT NULL AND target_id IS NOT NULL)
        OR (category = 'entity' AND source_id IS NULL AND target_id IS NULL))
);
CREATE INDEX object_by_source ON model_object (model_id, source_id, type_id);
CREATE INDEX object_by_target ON model_object (model_id, target_id, type_id);

CREATE TABLE model_view (
    model_id uuid NOT NULL REFERENCES model,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    name text NOT NULL,
    revision bigint NOT NULL DEFAULT 0,
    settings jsonb NOT NULL DEFAULT '{}',
    PRIMARY KEY (model_id, id)
);

CREATE TABLE occurrence (
    model_id uuid NOT NULL,
    view_id uuid NOT NULL,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    object_id uuid NOT NULL,
    parent_id uuid,
    from_occurrence uuid,
    to_occurrence uuid,
    label_override text,
    style jsonb NOT NULL DEFAULT '{}',
    geometry jsonb NOT NULL DEFAULT '{}',
    z_order integer NOT NULL DEFAULT 0,
    PRIMARY KEY (model_id, view_id, id),
    FOREIGN KEY (model_id, view_id) REFERENCES model_view ON DELETE CASCADE,
    FOREIGN KEY (model_id, object_id) REFERENCES model_object,
    FOREIGN KEY (model_id, view_id, parent_id) REFERENCES occurrence DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (model_id, view_id, from_occurrence) REFERENCES occurrence DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (model_id, view_id, to_occurrence) REFERENCES occurrence DEFERRABLE INITIALLY DEFERRED,
    CHECK ((from_occurrence IS NULL) = (to_occurrence IS NULL)),
    CHECK (parent_id IS DISTINCT FROM id)
);
CREATE INDEX occurrences_of_object ON occurrence (model_id, object_id);

CREATE TABLE source_document (
    model_id uuid NOT NULL REFERENCES model,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    source_key text NOT NULL,
    format text NOT NULL,
    content_hash text NOT NULL,
    imported_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (model_id, id),
    UNIQUE (model_id, source_key, content_hash)
);
CREATE TABLE source_binding (
    model_id uuid NOT NULL,
    document_id uuid NOT NULL,
    locator text NOT NULL,
    object_id uuid NOT NULL,
    PRIMARY KEY (model_id, document_id, locator),
    FOREIGN KEY (model_id, document_id) REFERENCES source_document,
    FOREIGN KEY (model_id, object_id) REFERENCES model_object
);
