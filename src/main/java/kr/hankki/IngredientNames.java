package kr.hankki;

import java.text.Normalizer;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.ObjectMapper;

/**
 * One name per ingredient ("계란" is "달걀"), from ingredient-names.json "aliases". Every place
 * that compares ingredient names goes through here; the app has the same table
 * (mobile/ingredientNames.ts, kept equal by a test).
 */
final class IngredientNames {

    private IngredientNames() {}

    static final Map<String, String> ALIASES = load();
    /** Aliases of two letters or more, longest first, for replacing inside longer words. */
    private static final List<String> INSIDE = ALIASES.keySet()
        .stream()
        .filter(key -> key.length() >= 2)
        .sorted(Comparator.comparingInt(String::length).reversed())
        .toList();

    private static Map<String, String> load() {
        try (var in = new ClassPathResource("ingredient-names.json").getInputStream()) {
            var aliases = new java.util.LinkedHashMap<String, String>();
            new ObjectMapper()
                .readTree(in)
                .path("aliases")
                .properties()
                .forEach(entry -> aliases.put(entry.getKey(), entry.getValue().asString()));
            return Map.copyOf(aliases);
        } catch (java.io.IOException e) {
            throw new IllegalStateException("ingredient-names.json is missing", e);
        }
    }

    /** The name an ingredient is compared by: spaces ignored ("닭 가슴살"), aliases applied. */
    static String canonical(String name) {
        String compact = Normalizer.normalize(
            name == null ? "" : name,
            Normalizer.Form.NFKC
        ).replaceAll("\\s+", "");
        return ALIASES.getOrDefault(compact, compact);
    }

    /**
     * Text with every alias written the canonical way, for search: "계란말이" -> "달걀말이".
     * One-letter aliases (파) only count as whole words, so "파스타" stays "파스타".
     */
    static String canonicalText(String text) {
        var out = new StringBuilder();
        for (String word : Normalizer.normalize(
            text == null ? "" : text,
            Normalizer.Form.NFKC
        ).split("\\s+")) {
            if (word.isEmpty()) continue;
            String next = ALIASES.getOrDefault(word, word);
            if (next.equals(word)) for (String key : INSIDE)
                next = next.replace(key, ALIASES.get(key));
            if (!out.isEmpty()) out.append(' ');
            out.append(next);
        }
        return out.toString();
    }
}
