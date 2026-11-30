package kr.hankki;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;

/**
 * One key per dish whatever the wording: "토마토 달걀볶음", "계란 토마토 볶음" and "달걀 토마토볶음" all
 * become "달걀+토마토|볶음". Words are compared as a set, ingredient synonyms are unified and the
 * dish type at the end is split off. Words written together ("토마토계란볶음") are split only when
 * every part is a known ingredient name (from the national food composition DB), so unrelated
 * dishes are never merged by guesswork.
 */
final class DishKey {

    private DishKey() {}

    /** Same name, different word (ingredient-names.json uses the same idea for ingredients). */
    private static final Map<String, String> SYNONYMS = Map.ofEntries(
        Map.entry("계란", "달걀"),
        Map.entry("파", "대파"),
        Map.entry("쇠고기", "소고기"),
        Map.entry("소세지", "소시지"),
        Map.entry("스파게티", "파스타"),
        Map.entry("양송이", "버섯"),
        Map.entry("신김치", "김치"),
        Map.entry("묵은지", "김치")
    );
    /** Words that describe, not identify, a dish. */
    private static final List<String> MODIFIERS = List.of(
        "초간단",
        "간단한",
        "간단",
        "초스피드",
        "매콤한",
        "매콤",
        "달콤한",
        "든든한",
        "엄마표",
        "집밥",
        "홈메이드",
        "건강한",
        "부드러운",
        "바삭한"
    );
    /** Dish types, longest first so "볶음밥" wins over "볶음". */
    private static final List<String> TYPES = List.of(
        "볶음밥",
        "비빔밥",
        "주먹밥",
        "비빔면",
        "볶음면",
        "칼국수",
        "부침개",
        "샐러드",
        "장아찌",
        "덮밥",
        "김밥",
        "국수",
        "라면",
        "볶음",
        "조림",
        "구이",
        "무침",
        "찌개",
        "전골",
        "튀김",
        "스튜",
        "수프",
        "부침",
        "말이",
        "냉채",
        "국",
        "탕",
        "전",
        "찜",
        "죽"
    )
        .stream()
        .sorted(Comparator.comparingInt(String::length).reversed())
        .toList();

    /** Ingredient names: the first part of every food in food-composition.json, plus synonyms. */
    private static final java.util.Set<String> WORDS = words();

    private static java.util.Set<String> words() {
        var words = new java.util.HashSet<String>();
        words.addAll(SYNONYMS.keySet());
        words.addAll(SYNONYMS.values());
        words.addAll(
            List.of("달걀", "대파", "쪽파", "파", "두부", "김치", "밥", "떡", "면", "어묵", "햄")
        );
        try (
            var in = new org.springframework.core.io.ClassPathResource(
                "food-composition.json"
            ).getInputStream()
        ) {
            for (var food : new tools.jackson.databind.ObjectMapper().readTree(in).path("foods")) {
                String first = food.path("name").asString("").split(",")[0].trim();
                if (first.matches("[가-힣]{1,6}")) words.add(first);
            }
        } catch (java.io.IOException | RuntimeException e) {
            // Without the DB only spaced names are split; keys stay correct, just less merged.
        }
        return java.util.Set.copyOf(words);
    }

    /** "토마토계란" -> [토마토, 계란] when it is made only of known words, else null. */
    private static List<String> split(String word) {
        int n = word.length();
        // best[i]: a split of word[0, i) into the fewest known words.
        @SuppressWarnings("unchecked")
        List<String>[] best = new List[n + 1];
        best[0] = List.of();
        for (int end = 1; end <= n; end++) for (
            int start = Math.max(0, end - 6);
            start < end;
            start++
        ) {
            if (best[start] == null) continue;
            String part = word.substring(start, end);
            if (!WORDS.contains(part)) continue;
            if (best[end] == null || best[start].size() + 1 < best[end].size()) {
                var next = new ArrayList<>(best[start]);
                next.add(part);
                best[end] = next;
            }
        }
        return best[n];
    }

    static String of(String name) {
        String text = Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFKC)
            .toLowerCase(Locale.ROOT)
            .replaceAll("\\([^)]*\\)", " ")
            .replaceAll("[^\\p{L}\\p{N}\\s]", " ")
            .trim();
        var words = new ArrayList<String>();
        for (String word : text.split("\\s+")) if (!word.isEmpty()) words.add(word);
        if (words.isEmpty()) return "";
        // The dish type is the last word, or the end of the last word ("달걀볶음").
        String type = "";
        String last = words.get(words.size() - 1);
        for (String candidate : TYPES)
            if (last.endsWith(candidate)) {
                type = candidate;
                last = last.substring(0, last.length() - candidate.length());
                break;
            }
        words.set(words.size() - 1, last);
        var parts = new TreeSet<String>();
        for (String word : words) {
            if (word.isEmpty() || MODIFIERS.contains(word)) continue;
            // "토마토와 달걀" / "두부랑": drop a joining particle.
            if (word.length() > 2 && word.matches(".*[와과랑]$")) word = word.substring(
                0,
                word.length() - 1
            );
            var pieces = WORDS.contains(word) ? null : split(word);
            if (pieces != null && pieces.size() > 1) for (String piece : pieces)
                parts.add(SYNONYMS.getOrDefault(piece, IngredientNames.canonical(piece)));
            else parts.add(SYNONYMS.getOrDefault(word, IngredientNames.canonical(word)));
        }
        return String.join("+", parts) + "|" + type;
    }
}
