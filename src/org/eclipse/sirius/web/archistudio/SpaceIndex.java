package org.eclipse.sirius.web.archistudio;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;


/** Queryable semantic identities and occurrences for a committed Vault snapshot. */
final class SpaceIndex {
    static void replace(JdbcTemplate db, JsonMapper json, UUID id, List<Workbench.Sheet> sheets, Map<String,Object> library) {
        String root=id.toString();
        var nodes=new LinkedHashMap<String,Object[]>();
        var edges=new LinkedHashMap<String,Object[]>();
        var placements=new ArrayList<Object[]>();
        Map<?,?> parents=library.get("parents") instanceof Map<?,?> map ? map : Map.of();
        Map<?,?> owners=library.get("owners") instanceof Map<?,?> map ? map : Map.of();
        var assessments=library.get("assessments") instanceof Map<?,?> map ? map : Map.of();
        nodes.put("space/"+root,new Object[]{root,"space/"+root,root,"Space","{}"});
        for(var field:List.of("documents","attachments")){
            if(!(library.get(field) instanceof List<?> items))continue;
            for(var item:items){
                var metadata=json.valueToTree(item).deepCopy();
                if(!(metadata instanceof tools.jackson.databind.node.ObjectNode info))continue;
                String key=(field.equals("documents")?"document/":"file/")+info.path("id").asString();
                String parent=info.hasNonNull("spaceId")?info.path("spaceId").asString():root;
                info.without(List.of("content","body","revisions"));
                nodes.put(key,new Object[]{root,key,"space/"+parent,field.equals("documents")?"Markdown":"Attachment",info.toString()});
            }
        }
        for(var model:ModelArchive.pack(sheets,json)){
            String owner="space/"+model.id();
            var metadata=json.createObjectNode().put("name",model.name());
            nodes.put(owner,new Object[]{root,owner,"space/"+Objects.toString(parents.get(model.id()),root),"Space",metadata.toString()});
            model.objects().forEach((key,node)->{
                String assigned=Objects.toString(owners.get(key.substring(key.indexOf('/')+1)),model.id());
                nodes.putIfAbsent(key,new Object[]{root,key,"space/"+assigned,node.path("kind").asString(),node.toString()});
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
        for(var def:nodes.entrySet()){
            String key=def.getKey().substring(def.getKey().indexOf('/')+1);
            if(assessments.containsKey(key)){
                var properties=(tools.jackson.databind.node.ObjectNode)json.readTree(def.getValue()[4].toString());
                properties.set("assessment",json.valueToTree(assessments.get(key)));
                def.getValue()[4]=properties.toString();
            }
        }
        db.update("DELETE FROM studio_space_object WHERE root_id=?",root);
        db.batchUpdate("INSERT INTO studio_space_object VALUES(?,?,?,?,?::jsonb)",new ArrayList<>(nodes.values()));
        db.batchUpdate("INSERT INTO studio_space_edge VALUES(?,?,?,?)",new ArrayList<>(edges.values()));
        db.batchUpdate("INSERT INTO studio_canvas_item VALUES(?,?,?,?,?::jsonb)",placements);
    }
}
