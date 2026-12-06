package org.eclipse.sirius.web.archistudio;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Queryable semantic identities and occurrences for a committed Vault snapshot. */
final class SpaceIndex {
    static void replace(JdbcTemplate db, JsonMapper json, UUID id, List<Workbench.Sheet> sheets, Map<String,Object> library) {
        String root=id.toString();
        var nodes=new LinkedHashMap<String,Object[]>();
        var edges=new LinkedHashMap<String,Object[]>();
        var placements=new ArrayList<Object[]>();
        Map<?,?> parents=library.get("parents") instanceof Map<?,?> map ? map : Map.of();
        for(var model:ModelArchive.pack(sheets,json)){
            String owner="space/"+model.id();
            var metadata=json.createObjectNode().put("name",model.name());
            nodes.put(owner,new Object[]{root,owner,Objects.toString(parents.get(model.id()),root),"Space",metadata.toString()});
            model.objects().forEach((key,node)->{
                nodes.putIfAbsent(key,new Object[]{root,key,owner,node.path("kind").asString(),node.toString()});
                if(node.hasNonNull("sourceObject"))edges.putIfAbsent(key,new Object[]{root,key,node.path("sourceObject").asString(),node.path("targetObject").asString()});
            });
            for(var view:model.views()){
                String canvas="canvas/"+view.path("id").asString();
                var settings=view.deepCopy();settings.without(List.of("nodes","links"));
                nodes.put(canvas,new Object[]{root,canvas,owner,"Canvas",settings.toString()});
                for(var section:List.of("nodes","links"))for(var item:view.path(section)){
                    placements.add(new Object[]{root,canvas,item.path("id").asString(),item.hasNonNull("object")?item.path("object").asString():null,item.toString()});
                }
            }
        }
        db.update("DELETE FROM studio_space_object WHERE root_id=?",root);
        db.batchUpdate("INSERT INTO studio_space_object VALUES(?,?,?,?,?::jsonb)",new ArrayList<>(nodes.values()));
        db.batchUpdate("INSERT INTO studio_space_edge VALUES(?,?,?,?)",new ArrayList<>(edges.values()));
        db.batchUpdate("INSERT INTO studio_canvas_item VALUES(?,?,?,?,?::jsonb)",placements);
    }
}
