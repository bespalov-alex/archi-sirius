package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import javax.xml.parsers.ParserConfigurationException;
import org.eclipse.emf.ecore.resource.ResourceSet;
import org.eclipse.sirius.components.emf.ResourceMetadataAdapter;
import org.eclipse.sirius.components.emf.services.JSONResourceFactory;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.components.graphql.api.UploadFile;
import org.eclipse.sirius.web.application.document.services.LoadingReport;
import org.eclipse.sirius.web.application.document.services.UploadFileLoader;
import org.eclipse.sirius.web.application.document.services.api.IUploadFileLoader;
import org.eclipse.sirius.web.application.document.services.api.UploadedResource;
import org.eclipse.sirius.web.core.domain.results.Failure;
import org.eclipse.sirius.web.core.domain.results.IResult;
import org.eclipse.sirius.web.core.domain.results.Success;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;
import org.xml.sax.SAXException;

@Primary
@Service
public class StudioUpload implements IUploadFileLoader {
    private final UploadFileLoader original;

    public StudioUpload(UploadFileLoader original) {
        this.original = original;
    }

    @Override
    public IResult<UploadedResource> load(ResourceSet resourceSet, IEMFEditingContext context, UploadFile file,
                                          boolean allowProxies, boolean readOnly) {
        if (!file.getName().toLowerCase(Locale.ROOT).endsWith(".xml")) {
            return original.load(resourceSet, context, file, allowProxies, readOnly);
        }
        try (var stream = file.getInputStream()) {
            var imported = new ExchangeImport().read(stream);
            var resource = new JSONResourceFactory().createResourceFromPath(UUID.randomUUID().toString());
            resource.eAdapters().add(new ResourceMetadataAdapter(imported.name(), readOnly));
            resource.getContents().addAll(imported.sheets());
            context.getDomain().getResourceSet().getResources().add(resource);
            return new Success<>(new UploadedResource(resource, Map.of(), new LoadingReport(imported.report())));
        } catch (IllegalArgumentException exception) {
            return new Failure<>(exception.getMessage());
        } catch (IOException | SAXException | ParserConfigurationException exception) {
            return new Failure<>(Messages.get("cannot.read.archimate.exchange.xml.check.that.the.file.is"));
        }
    }
}
