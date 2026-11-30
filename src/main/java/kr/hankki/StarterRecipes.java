package kr.hankki;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Fills the recipe catalog with hand-written starter recipes (starter-recipes.json) so a new server
 * is never empty. Each recipe has a fixed id derived from its name: restarts add only missing ones
 * and never revive a recipe an admin hid. Set STARTER_RECIPES=false to turn this off.
 *
 * With an OpenAI key, each starter also gets a high-quality AI photo (STARTER_PHOTO_QUALITY), made
 * once in the background after startup and then served from disk. Without a key the app shows the
 * recipe's emoji instead.
 */
@Component
class StarterRecipes implements InitializingBean {

    private static final Logger log = LoggerFactory.getLogger(StarterRecipes.class);
    private final ObjectMapper json;
    private final RecipeStats stats;
    private final RecipePhotos photos;
    private final OpenAi ai;
    private final boolean enabled;
    private final boolean publicRecipes;
    private final List<UUID> photoIds = new ArrayList<>();

    StarterRecipes(
        ObjectMapper json,
        RecipeStats stats,
        RecipePhotos photos,
        OpenAi ai,
        @Value("${STARTER_RECIPES:true}") boolean enabled,
        // PUBLIC_RECIPES=false skips the 식약처 import (tests about the starter set use it).
        @Value("${PUBLIC_RECIPES:true}") boolean publicRecipes
    ) {
        this.json = json;
        this.stats = stats;
        this.photos = photos;
        this.ai = ai;
        this.enabled = enabled;
        this.publicRecipes = publicRecipes;
    }

    static UUID key(String name) {
        return UUID.nameUUIDFromBytes(("starter:" + name).getBytes(StandardCharsets.UTF_8));
    }

    static String id(String name) {
        return "ai-" + key(name);
    }

    /** Runs before the web server opens, so the first request already sees the starters. */
    @Override
    public void afterPropertiesSet() throws IOException {
        if (!enabled) return;
        // One batch of Firestore writes instead of ~1,200 requests the first time.
        stats.bulk(this::seed);
    }

    private void seed() throws IOException {
        int added = 0;
        try (var input = getClass().getResourceAsStream("/starter-recipes.json")) {
            for (var node : json.readTree(input)) {
                var recipe = ((ObjectNode) node).deepCopy();
                String name = recipe.path("name").asString();
                recipe
                    .put("id", id(name))
                    .put("source", "starter")
                    .put("servings", 2)
                    .put(
                        "menuKey",
                        Normalizer.normalize(name, Normalizer.Form.NFKC)
                            .replaceAll("\\s+", "")
                            .toLowerCase(Locale.ROOT)
                    )
                    .put("matched", 0);
                var missing = recipe.putArray("missing");
                for (var ingredient : recipe.path("ingredients")) {
                    ((ObjectNode) ingredient).put("owned", false);
                    missing.add(ingredient.path("name").asString());
                }
                recipe.putArray("seasonings");
                recipe.putArray("swaps");
                var photo = key(name);
                // A bundled photo (seed/recipe-photos, copied in by the Docker image) shows even without a key.
                if (ai.enabled() || photos.exists(photo)) {
                    photos.registerStarter(photo, recipe);
                    recipe.set(
                        "photo",
                        json.valueToTree(
                            Map.of("url", "/api/recipe-photos/" + photo, "generated", true)
                        )
                    );
                    photoIds.add(photo);
                }
                if (stats.seed(recipe)) added++;
            }
        }
        if (added > 0) log.info("Added {} starter recipes to the catalog", added);
        if (publicRecipes) seedPublic();
    }

    /**
     * Recipes imported from the 식약처 조리식품 레시피 DB (scripts/import-cookrcp.mjs). They carry
     * their own photo URL; allergens are filled in from ingredient names like AI recipes.
     */
    private void seedPublic() throws IOException {
        var resource = getClass().getResourceAsStream("/public-recipes.json");
        if (resource == null) return;
        int added = 0;
        try (resource) {
            for (var node : json.readTree(resource)) {
                var recipe = ((ObjectNode) node).deepCopy();
                String name = recipe.path("name").asString("");
                if (name.isBlank()) continue;
                recipe
                    .put("id", id(name))
                    .put("source", "public")
                    .put("servings", 2)
                    .put(
                        "menuKey",
                        Normalizer.normalize(name, Normalizer.Form.NFKC)
                            .replaceAll("\\s+", "")
                            .toLowerCase(Locale.ROOT)
                    )
                    .put("matched", 0);
                var missing = recipe.putArray("missing");
                for (var ingredient : recipe.path("ingredients")) {
                    ((ObjectNode) ingredient).put("owned", false);
                    missing.add(ingredient.path("name").asString());
                }
                recipe.putArray("seasonings");
                recipe.putArray("swaps");
                recipe.set(
                    "allergens",
                    json.valueToTree(
                        RecipeVocabulary.allergensOf(
                            recipe.path("ingredients"),
                            recipe.path("allergens")
                        )
                    )
                );
                if (stats.seed(recipe)) added++;
            }
        }
        if (added > 0) log.info("Added {} public recipes (식약처) to the catalog", added);
    }

    /** Makes missing starter photos one at a time so no visitor waits for a high-quality image. */
    @EventListener(ApplicationReadyEvent.class)
    void preparePhotos() {
        var pending = photoIds
            .stream()
            .filter(id -> {
                try {
                    return !photos.exists(id);
                } catch (IOException e) {
                    log.warn("Starter photo {} check failed: {}", id, e.getMessage());
                    return false;
                }
            })
            .toList();
        if (pending.isEmpty()) return;
        Thread.ofVirtual()
            .name("starter-photos")
            .start(() -> {
                log.info("Generating {} starter recipe photos", pending.size());
                int made = 0;
                for (var id : pending) {
                    try {
                        photos.ensure(id);
                        made++;
                    } catch (Exception e) {
                        log.warn("Starter photo {} failed: {}", id, e.getMessage());
                    }
                }
                log.info("Starter recipe photos ready: {}/{}", made, pending.size());
            });
    }
}
