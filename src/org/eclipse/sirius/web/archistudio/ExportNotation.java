package org.eclipse.sirius.web.archistudio;

import java.nio.file.Files;
import java.nio.file.Path;
import tools.jackson.databind.json.JsonMapper;

/** Build-time catalog for the standalone workbench. */
public final class ExportNotation {
    public static void main(String[] args) throws Exception {
        var json=JsonMapper.builder().build();
        Files.write(Path.of(args[0]),json.writeValueAsBytes(WorkbenchController.catalog(new RelationshipRules(json))));
    }
}
