package kr.hankki;

import java.io.IOException;
import java.util.HashSet;
import java.util.Set;
import java.util.function.Predicate;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The user's diet and allergies as a rule for catalog browsing: vegetarian/vegan keep only
 * recipes tagged for it, and "avoid" names (labelled allergens like 난류 or plain ingredients
 * like 새우) hide any recipe whose allergen labels or ingredients hit them. Matching mirrors the
 * AI recommendation path: aliases from ingredient-names.json widen an allergen to the
 * ingredients that contain it (밀 → 파스타, 간장 …).
 */
@Component
class DietFilter {

    private static final Set<String> DIETS = Set.of(
        "none",
        "vegetarian",
        "vegan",
        "lowcal",
        "highprotein"
    );
    private final JsonNode names;

    DietFilter(ObjectMapper json) throws IOException {
        try (var in = new ClassPathResource("ingredient-names.json").getInputStream()) {
            names = json.readTree(in);
        }
    }

    private String normalize(String name) {
        return names.path("aliases").path(name.trim()).asString(name.trim());
    }

    /** Null when nothing is filtered, so callers keep their plain SQL paging. */
    Predicate<JsonNode> rule(String diet, String avoid) {
        if (!DIETS.contains(diet) || avoid.length() > 800) throw RecipeService.bad();
        var blocked = new HashSet<String>();
        for (String raw : avoid.split(",")) {
            if (raw.isBlank()) continue;
            if (raw.length() > 40 || blocked.size() > 60) throw RecipeService.bad();
            String name = normalize(raw);
            blocked.add(name);
            // 난류 is the label; the alias table keys eggs as 달걀.
            String key = name.equals("난류") ? "달걀" : name;
            for (var alias : names.path("allergens").path(key)) blocked.add(alias.asString());
            if (name.equals("달걀")) blocked.add("난류");
        }
        boolean vegetarian = diet.equals("vegetarian"),
            vegan = diet.equals("vegan");
        boolean lowcal = diet.equals("lowcal"),
            highprotein = diet.equals("highprotein");
        if (blocked.isEmpty() && !vegetarian && !vegan && !lowcal && !highprotein) return null;
        return recipe -> {
            var tags = new HashSet<String>();
            for (var tag : recipe.path("diet")) tags.add(tag.asString());
            if (vegan && !tags.contains("비건")) return false;
            if (vegetarian && !tags.contains("채식") && !tags.contains("비건")) return false;
            if (
                (lowcal || highprotein) &&
                !recipe.path("nutritionCalculation").path("status").asString().equals("complete")
            ) return false;
            if (
                lowcal && (!recipe.has("calories") || recipe.path("calories").asDouble() > 500)
            ) return false;
            if (
                highprotein && recipe.path("nutrition").path("protein").asDouble() < 20
            ) return false;
            for (var allergen : recipe.path("allergens"))
                if (blocked.contains(allergen.asString())) return false;
            for (String part : new String[] { "ingredients", "seasonings" })
                for (var item : recipe.path(part))
                    if (blocked.contains(normalize(item.path("name").asString("")))) return false;
            return true;
        };
    }
}
