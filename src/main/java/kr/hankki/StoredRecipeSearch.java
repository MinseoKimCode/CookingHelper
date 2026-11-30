package kr.hankki;

import java.io.IOException;
import java.text.Normalizer;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Searches the entire visible catalog, including public recipes, without generating food. */
@Component
class StoredRecipeSearch {

    private final RecipeStats stats;
    private final DietFilter diets;
    private final IngredientNutrition ingredientNutrition;
    private final ObjectMapper json;
    private final JsonNode aliases;

    StoredRecipeSearch(
        RecipeStats stats,
        DietFilter diets,
        ObjectMapper json,
        IngredientNutrition ingredientNutrition
    ) throws IOException {
        this.ingredientNutrition = ingredientNutrition;
        this.stats = stats;
        this.diets = diets;
        this.json = json;
        try (var in = new ClassPathResource("ingredient-names.json").getInputStream()) {
            aliases = json.readTree(in).path("aliases");
        }
    }

    private String normalize(String name) {
        return IngredientNames.canonical(name);
    }

    private String dish(String name) {
        String dish = DishKey.of(name);
        return dish.equals("|") ? key(name) : dish;
    }

    private String key(String name) {
        return Normalizer.normalize(name, Normalizer.Form.NFKC)
            .replaceAll("\\s+", "")
            .toLowerCase(Locale.ROOT);
    }

    Map<?, ?> search(
        JsonNode body,
        Set<String> owned,
        Set<String> pantry,
        String cuisine,
        String diet,
        String priority,
        int servings,
        int extras,
        int count
    ) throws IOException {
        var excluded = new ArrayList<String>();
        body.path("excluded").forEach(item -> excluded.add(item.asString()));
        var rule = diets.rule(diet, String.join(",", excluded));
        var previous = new HashSet<String>();
        if (body.path("more").asBoolean(false)) {
            body.path("recentMenus").forEach(item -> {
                previous.add(key(item.asString()));
                previous.add(DishKey.of(item.asString()));
            });
            body.path("previousKeys").forEach(item -> {
                previous.add(key(item.asString()));
                previous.add(DishKey.of(item.asString()));
            });
        }
        var matches = new ArrayList<ObjectNode>();
        for (var recipe : stats.recommendationCandidates()) {
            if (rule != null && !rule.test(recipe)) continue;
            if (
                !Set.of("all", "personal").contains(cuisine) &&
                !cuisine.equals(recipe.path("cuisine").asString())
            ) continue;
            if (recipe.path("level").asInt() > body.path("level").asInt()) continue;
            String recipeName = recipe.path("name").asString();
            if (
                previous.contains(key(recipeName)) || previous.contains(DishKey.of(recipeName))
            ) continue;
            if (
                diet.equals("lowcal") &&
                (!recipe.has("calories") || recipe.path("calories").asInt() > 500)
            ) continue;
            if (diet.equals("highprotein")) {
                boolean tagged = false;
                for (var tag : recipe.path("diet"))
                    if (tag.asString().equals("고단백")) tagged = true;
                if (!tagged) continue;
            }
            var main = json.createArrayNode();
            var seasonings = json.createArrayNode();
            var missing = new LinkedHashSet<String>();
            var matched = new HashSet<String>();
            boolean usesPriority = priority.isEmpty();
            double scale = (double) servings / Math.max(1, recipe.path("servings").asInt(2));
            for (String part : List.of("ingredients", "seasonings"))
                for (var raw : recipe.path(part)) {
                    String name = normalize(raw.path("name").asString());
                    if (owned.contains(name)) matched.add(name);
                    if (name.equals(normalize(priority))) usesPriority = true;
                    boolean have =
                        owned.contains(name) || pantry.contains(name) || name.equals("물");
                    if (!have) missing.add(name);
                    var item = ((ObjectNode) raw).deepCopy().put("name", name).put("owned", have);
                    if (item.path("amount").isNumber()) item.put(
                        "amount",
                        item.path("amount").asDouble() * scale
                    );
                    if (
                        !owned.contains(name) && (pantry.contains(name) || name.equals("물"))
                    ) seasonings.add(item);
                    else main.add(item);
                }
            if (matched.isEmpty() || !usesPriority || missing.size() > extras) continue;
            String filter = body.path("filter").asString("all");
            int time = recipe.path("time").asInt();
            if (
                (filter.equals("ready") && !missing.isEmpty()) ||
                (filter.equals("easy") && recipe.path("level").asInt() != 0) ||
                (filter.equals("ten") && time > 10) ||
                (filter.equals("quick") && time > 20) ||
                (filter.equals("thirty") && time > 30) ||
                (filter.equals("light") &&
                    (!recipe.has("calories") || recipe.path("calories").asInt() > 500))
            ) continue;
            var copy = recipe
                .deepCopy()
                .put("servings", servings)
                .put("matched", matched.size())
                .put("menuKey", key(recipe.path("name").asString()));
            copy.set("ingredients", main);
            copy.set("seasonings", seasonings);
            copy.set("missing", json.valueToTree(missing));
            copy.putArray("missingSeasonings");
            copy.putArray("swaps");
            ingredientNutrition.calculate(copy);
            matches.add(copy);
        }
        matches.sort(
            Comparator.<ObjectNode>comparingInt(r -> r.path("missing").size())
                .thenComparing(
                    Comparator.comparingInt((ObjectNode r) -> r.path("matched").asInt()).reversed()
                )
                .thenComparingInt(r -> r.path("time").asInt())
                .thenComparing(r -> r.path("name").asString())
                .thenComparing(r -> r.path("id").asString())
        );
        var unique = new LinkedHashMap<String, ObjectNode>();
        // The same dish in other words ("계란찜" / "달걀찜") is listed once.
        for (var recipe : matches) unique.putIfAbsent(dish(recipe.path("name").asString()), recipe);
        var result = unique.values().stream().limit(count).toList();
        return Map.of(
            "recipes",
            result,
            "mode",
            "stored",
            "message",
            result.isEmpty()
                ? "등록된 레시피에서 조건에 맞는 새 요리를 찾지 못했어요. 추가 재료 허용 개수나 식단 설정을 확인해 주세요."
                : "식약처 공공데이터·기본 레시피·등록된 요리에서 재료와 조건에 맞춰 찾았어요."
        );
    }
}
