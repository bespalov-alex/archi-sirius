package org.eclipse.sirius.web.archistudio;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.eclipse.emf.ecore.util.EcoreUtil;
import org.eclipse.sirius.components.core.api.*;
import org.eclipse.sirius.components.emf.ResourceMetadataAdapter;
import org.eclipse.sirius.components.emf.services.IDAdapter;
import org.eclipse.sirius.components.emf.services.JSONResourceFactory;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.components.events.ICause;
import org.eclipse.sirius.web.application.editingcontext.EditingContext;
import org.eclipse.sirius.web.application.project.services.api.*;
import org.springframework.stereotype.Service;

@Service
public class StudioProject implements IProjectTemplateProvider, ISemanticDataInitializer, IEditingContextProcessor {
    private static final String TEMPLATE = "archi-sirius";
    private final IEditingContextPersistenceService persistence;

    public StudioProject(IEditingContextPersistenceService persistence) {
        this.persistence = persistence;
    }

    @Override
    public List<ProjectTemplate> getProjectTemplates() {
        return List.of(new ProjectTemplate(TEMPLATE, "ArchiMate + BPMN", "/archistudio/template.svg", List.of(), List.of()));
    }

    @Override
    public boolean canHandle(String template) {
        return TEMPLATE.equals(template);
    }

    @Override
    public void handle(ICause cause, IEditingContext context, String template) {
        if (context instanceof IEMFEditingContext emf) {
            var resource = new JSONResourceFactory().createResourceFromPath(UUID.randomUUID().toString());
            resource.eAdapters().add(new ResourceMetadataAdapter("Architecture"));
            resource.getContents().add(Model.create(Model.SHEET, "Architecture & process"));
            emf.getDomain().getResourceSet().getResources().add(resource);
            persistence.persist(cause, context);
        }
    }

    @Override
    public void preProcess(IEditingContext context) {
        if (context instanceof EditingContext emf) {
            emf.getDomain().getResourceSet().getPackageRegistry().put(Model.URI, Model.PACKAGE);
            var view = new StudioView().create();
            var resource = new JSONResourceFactory().createResourceFromPath(stableId("archi-sirius-view").toString());
            resource.getContents().add(view);
            view.eAllContents().forEachRemaining(element -> {
                // Descriptions keep their identifiers across restarts and palette changes.
                var key = element instanceof org.eclipse.sirius.components.view.diagram.NodeDescription node
                    ? "node/" + node.getName()
                    : element instanceof org.eclipse.sirius.components.view.diagram.EdgeDescription edge
                        ? "edge/" + edge.getName()
                        : EcoreUtil.getURI(element).toString();
                element.eAdapters().add(new IDAdapter(stableId(key)));
            });
            emf.getViews().add(view);
        }
    }

    private UUID stableId(String key) {
        return UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8));
    }
}
