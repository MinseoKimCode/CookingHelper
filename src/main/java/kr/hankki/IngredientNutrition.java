package kr.hankki;

import java.io.IOException;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Sum edible ingredient grams × official composition per 100g, then divide by servings. */
@Component
class IngredientNutrition {

    private final ObjectMapper json;
    private final Map<String, JsonNode> foods = new HashMap<>();
    private final Map<String, JsonNode> aliases = new HashMap<>();
    private final JsonNode source;
    private final JsonNode measures;
    private static final List<String> NUTRIENTS = List.of(
        "calories",
        "carbs",
        "protein",
        "fat",
        "sodium"
    );

    IngredientNutrition(ObjectMapper json) throws IOException {
        this.json = json;
        JsonNode db = resource("food-composition.json");
        source = db.path("source");
        measures = resource("food-measures.json").path("measures");
        var raw = new HashMap<String, List<JsonNode>>();
        for (var food : db.path("foods")) {
            foods.put(key(food.path("name").asString()), food);
            String name = food.path("name").asString();
            if (name.endsWith(", 생것")) raw.computeIfAbsent(name.split(",")[0], ignored ->
                new ArrayList<>()
            ).add(food);
        }
        // Generic raw entries take precedence. Never select an arbitrary variety/cut in a tie.
        for (var group : raw.entrySet()) {
            int shortest = group
                .getValue()
                .stream()
                .mapToInt(food -> food.path("name").asString().split(",").length)
                .min()
                .orElse(0);
            var candidates = group
                .getValue()
                .stream()
                .filter(food -> food.path("name").asString().split(",").length == shortest)
                .toList();
            if (candidates.size() == 1) aliases.put(key(group.getKey()), candidates.get(0));
        }
        var mapping = resource("food-composition-aliases.json");
        for (String name : mapping.propertyNames()) {
            JsonNode food = foods.get(key(mapping.path(name).asString()));
            if (food == null) throw new IOException("Unknown composition mapping: " + name);
            aliases.put(key(name), food);
        }
    }

    private JsonNode resource(String name) throws IOException {
        try (var in = new ClassPathResource(name).getInputStream()) {
            return json.readTree(in);
        }
    }

    private static String key(String name) {
        return name.replaceAll("[\\s,]", "");
    }

    void calculate(ObjectNode recipe) {
        // Reported recipe totals are not evidence for an ingredient-based calculation.
        recipe.remove("calories");
        recipe.remove("nutrition");
        var calculation = json
            .createObjectNode()
            .put("version", 1)
            .put("basis", "ingredients")
            .put("method", "raw-ingredient-sum")
            .put("servings", recipe.path("servings").asInt());
        calculation.set("source", source.deepCopy());
        var rows = calculation.putArray("ingredients");
        var missing = calculation.putArray("missing");
        double[] totals = new double[NUTRIENTS.size()];
        int count = 0,
            matched = 0;
        for (String part : List.of("ingredients", "seasonings"))
            for (var ingredient : recipe.path(part)) {
                count++;
                String name = ingredient.path("name").asString();
                String unit = ingredient.path("unit").asString().trim();
                double amount = ingredient.path("amount").asDouble(-1);
                double grams = switch (unit) {
                    case "g", "그램" -> amount;
                    case "kg", "킬로그램" -> amount * 1000;
                    default -> -1;
                };
                var row = rows
                    .addObject()
                    .put("name", name)
                    .put("amount", amount)
                    .put("unit", unit);
                // Water adds no energy/macros; dissolved minerals are not silently assumed to be zero.
                String identity = ingredient.path("nutritionName").asString(name);
                if (identity.startsWith("다진 ")) identity = identity.substring(3);
                else if (identity.startsWith("다진")) identity = identity.substring(2);
                if (grams < 0 && amount > 0 && Double.isFinite(amount)) {
                    var reference = measures.path(key(identity) + "|" + unit);
                    if (reference.path("grams").isNumber()) {
                        grams = amount * reference.path("grams").asDouble();
                        row.put("weightEstimated", true);
                        row.set("weightReference", reference.deepCopy());
                    }
                }
                JsonNode food = foods.getOrDefault(key(identity), aliases.get(key(identity)));
                for (String state : List.of("데친", "삶은", "볶은")) {
                    if (!identity.startsWith(state + " ")) continue;
                    String base = identity.substring(state.length() + 1);
                    food = foods.get(key(base + ", " + state + "것"));
                }
                String problem =
                    grams < 0 || !Double.isFinite(grams)
                        ? "중량 환산 근거 없음"
                        : food == null
                          ? "표준 식품 연결 필요"
                          : "";
                if (food != null && problem.isEmpty()) for (String nutrient : NUTRIENTS)
                    if (!food.path(nutrient).isNumber()) problem = "원본 성분 누락";
                if (!problem.isEmpty()) {
                    missing.addObject().put("name", name).put("reason", problem);
                    row.put("status", "missing");
                    continue;
                }
                matched++;
                row.put("status", "matched")
                    .put("grams", grams)
                    .put("foodCode", food.path("code").asString())
                    .put("foodName", food.path("name").asString());
                var contribution = row.putObject("total");
                for (int i = 0; i < NUTRIENTS.size(); i++) {
                    double value = (food.path(NUTRIENTS.get(i)).asDouble() * grams) / 100;
                    totals[i] += value;
                    contribution.put(NUTRIENTS.get(i), Math.round(value * 1000) / 1000.0);
                }
            }
        boolean complete = count > 0 && missing.isEmpty() && recipe.path("servings").asInt(0) > 0;
        calculation
            .put("status", complete ? "complete" : "partial")
            .put("matched", matched)
            .put("count", count);
        var subtotal = calculation.putObject("subtotal");
        for (int i = 0; i < NUTRIENTS.size(); i++) subtotal.put(
            NUTRIENTS.get(i),
            Math.round(totals[i] * 100) / 100.0
        );
        if (complete) {
            int servings = recipe.path("servings").asInt();
            recipe.put("calories", Math.round((totals[0] / servings) * 10) / 10.0);
            var nutrition = recipe.putObject("nutrition");
            for (int i = 1; i < NUTRIENTS.size(); i++) nutrition.put(
                NUTRIENTS.get(i),
                Math.round((totals[i] / servings) * 100) / 100.0
            );
        }
        recipe.set("nutritionCalculation", calculation);
        // Rebuild nutrition claims from the calculation rather than AI/source recipe labels.
        var diet = json.createArrayNode();
        for (var tag : recipe.path("diet"))
            if (!Set.of("저칼로리", "고단백").contains(tag.asString())) diet.add(tag.asString());
        if (complete && recipe.path("calories").asDouble() <= 500) diet.add("저칼로리");
        if (complete && recipe.path("nutrition").path("protein").asDouble() >= 20) diet.add(
            "고단백"
        );
        recipe.set("diet", diet);
    }
}
