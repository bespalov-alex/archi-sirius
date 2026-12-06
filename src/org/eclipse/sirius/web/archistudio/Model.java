package org.eclipse.sirius.web.archistudio;

import java.util.List;
import org.eclipse.emf.ecore.*;
import org.eclipse.emf.ecore.util.EcoreUtil;

final class Model {
    static final String URI = "https://archi-sirius.local/model/1";
    private static final EcoreFactory FACTORY = EcoreFactory.eINSTANCE;
    static final EPackage PACKAGE = FACTORY.createEPackage();
    static final EClass SHEET = type("Sheet");
    static final EClass NODE = type("Element");
    static final EClass LINK = type("Relationship");

    static final EClass PROFILE = type("ModelNotation");
    static final EClass CATALOG = type("ModelCatalog");
    static final String CATALOG_ID = "archi-sirius:inventory";

    static {
        PACKAGE.setName("archistudio");
        PACKAGE.setNsPrefix("archistudio");
        PACKAGE.setNsURI(URI);
        for (EClass type : List.of(SHEET, NODE, LINK, CATALOG)) {
            attribute(type, "name");
            attribute(type, "externalId");
            attribute(type, "documentation");
            attribute(type, "details");
        }
        for (EClass owner : List.of(SHEET, CATALOG)) {
            attribute(owner, "archimateVersion");
            attribute(owner, "appearance");
            attribute(owner, "folders");
            reference(owner, "elements", NODE, true, true);
            reference(owner, "relationships", LINK, true, true);
        }

        for (var field : List.of("x", "y", "width", "height", "presentation", "style", "concept")) {
            attribute(NODE, field);
        }
        attribute(NODE, "kind");
        attribute(NODE, "family");
        attribute(NODE, "exchangeBounds");
        attribute(LINK, "kind");
        attribute(LINK, "nested");
        attribute(LINK, "route");
        reference(NODE, "parent", NODE, false, false);
        reference(LINK, "source", NODE, false, false);
        reference(LINK, "target", NODE, false, false);
        reference(LINK, "sourceLink", LINK, false, false);
        reference(LINK, "targetLink", LINK, false, false);
        EcoreUtil.freeze(PACKAGE);
    }

    private static EClass type(String name) {
        var type = FACTORY.createEClass();
        type.setName(name);
        PACKAGE.getEClassifiers().add(type);
        return type;
    }

    private static void attribute(EClass type, String name) {
        var feature = FACTORY.createEAttribute();
        feature.setName(name);
        feature.setEType(EcorePackage.Literals.ESTRING);
        type.getEStructuralFeatures().add(feature);
    }

    private static void reference(EClass owner, String name, EClass type, boolean many, boolean containment) {
        var feature = FACTORY.createEReference();
        feature.setName(name);
        feature.setEType(type);
        feature.setUpperBound(many ? -1 : 1);
        feature.setContainment(containment);
        owner.getEStructuralFeatures().add(feature);
    }

    static EObject newInventory() {
        var inventory = create(CATALOG, "Model catalog");
        set(inventory, "externalId", CATALOG_ID);
        return inventory;
    }

    static EObject create(EClass type, String name) {
        var object = PACKAGE.getEFactoryInstance().create(type);
        set(object, "name", name);
        return object;
    }

    static Object get(EObject object, String name) {
        return object.eGet(object.eClass().getEStructuralFeature(name));
    }

    static String text(EObject object, String name) {
        return get(object, name) instanceof String text ? text : "";
    }

    static void set(EObject object, String name, Object value) {
        object.eSet(object.eClass().getEStructuralFeature(name), value);
    }

    @SuppressWarnings("unchecked")
    static List<EObject> children(EObject object, String name) {
        return (List<EObject>) object.eGet(object.eClass().getEStructuralFeature(name));
    }
}
