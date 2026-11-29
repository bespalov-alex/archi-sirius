package org.eclipse.sirius.web.archistudio;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class RepositoryCors implements WebMvcConfigurer {
    private final String[] origins;
    public RepositoryCors(@Value("${archistudio.repository.allowed-origins:}") String[] origins) {
        this.origins = origins;
    }
    @Override public void addCorsMappings(CorsRegistry registry) {
        if (origins.length > 0) registry.addMapping("/api/archistudio/vault/**")
            .allowedOriginPatterns(origins).allowCredentials(true).allowedMethods("GET", "POST", "PUT", "DELETE");
    }
}
