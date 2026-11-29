package org.eclipse.sirius.web.archistudio;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
import org.springframework.context.i18n.LocaleContextHolder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class Messages {
    private static final Pattern ARGUMENT = Pattern.compile("\\{(\\d+)\\}");
    private static final Map<String,JsonNode> CATALOGS = Map.of("en", load("en"), "ru", load("ru"));

    private static JsonNode load(String language) {
        try (var stream = Messages.class.getResourceAsStream("/static/archistudio/locales/" + language + ".json")) {
            return JsonMapper.builder().build().readTree(stream);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    static String get(String key, Object... arguments) {
        var catalog = CATALOGS.getOrDefault(LocaleContextHolder.getLocale().getLanguage(), CATALOGS.get("en"));
        var pattern = catalog.path(key).asString(CATALOGS.get("en").path(key).asString(key));
        return arguments.length == 0 ? pattern : ARGUMENT.matcher(pattern).replaceAll(match ->
                Matcher.quoteReplacement(String.valueOf(arguments[Integer.parseInt(match.group(1))])));
    }

    private Messages() {}
}
