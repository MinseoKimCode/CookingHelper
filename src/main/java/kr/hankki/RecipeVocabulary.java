package kr.hankki;

import java.util.*;

/** Fixed cooking vocabulary: cuisines, allergens and their keywords, diet tags and seasonal produce. */
final class RecipeVocabulary {

    private RecipeVocabulary() {}

    /**
     * Labelled allergens for a recipe: the given labels (kept when valid) plus any allergen whose
     * keyword appears in an ingredient name. Over-warning is the safe side.
     */
    static List<String> allergensOf(
        tools.jackson.databind.JsonNode ingredients,
        Iterable<tools.jackson.databind.JsonNode> labels
    ) {
        var result = new ArrayList<String>();
        for (var label : labels)
            if (
                ALLERGENS.contains(label.asString("")) && !result.contains(label.asString())
            ) result.add(label.asString());
        for (var item : ingredients) {
            String name = item.path("name").asString("").replace(" ", "");
            for (var entry : ALLERGEN_KEYWORDS.entrySet()) {
                boolean hit = entry
                    .getValue()
                    .stream()
                    .anyMatch(word ->
                        word.startsWith("=")
                            ? name.equals(word.substring(1)) || name.endsWith(word.substring(1))
                            : name.contains(word)
                    );
                if (hit && !result.contains(entry.getKey())) result.add(entry.getKey());
            }
        }
        return result;
    }

    static final Set<String> CUISINES = Set.of(
        "korean",
        "chinese",
        "japanese",
        "western",
        "asian",
        "snack",
        "fusion",
        "dessert",
        "other"
    );
    static final Set<String> ALLERGENS = Set.of(
        "난류",
        "우유",
        "메밀",
        "땅콩",
        "대두",
        "밀",
        "고등어",
        "게",
        "새우",
        "돼지고기",
        "복숭아",
        "토마토",
        "아황산류",
        "호두",
        "닭고기",
        "쇠고기",
        "오징어",
        "조개류",
        "잣"
    );
    // Ingredient keywords for Korean labelled allergens; "=" means the name must equal or end with the word.
    static final Map<String, List<String>> ALLERGEN_KEYWORDS = Map.ofEntries(
        Map.entry("난류", List.of("달걀", "계란", "메추리알", "마요네즈")),
        Map.entry(
            "우유",
            List.of(
                "우유",
                "버터",
                "치즈",
                "생크림",
                "휘핑크림",
                "요거트",
                "요구르트",
                "연유",
                "분유"
            )
        ),
        Map.entry("메밀", List.of("메밀")),
        Map.entry("땅콩", List.of("땅콩")),
        Map.entry(
            "대두",
            List.of(
                "대두",
                "콩",
                "두부",
                "간장",
                "된장",
                "고추장",
                "쌈장",
                "춘장",
                "청국장",
                "두유",
                "유부",
                "굴소스",
                "미소"
            )
        ),
        Map.entry(
            "밀",
            List.of(
                "밀",
                "간장",
                "된장",
                "고추장",
                "춘장",
                "부침가루",
                "튀김가루",
                "빵가루",
                "면",
                "국수",
                "파스타",
                "스파게티",
                "떡볶이떡",
                "빵",
                "만두",
                "또띠아",
                "카레"
            )
        ),
        Map.entry("고등어", List.of("고등어")),
        Map.entry("게", List.of("=게", "꽃게", "게살", "게맛살")),
        Map.entry("새우", List.of("새우")),
        Map.entry(
            "돼지고기",
            List.of("돼지", "삼겹살", "목살", "베이컨", "햄", "소시지", "스팸", "족발")
        ),
        Map.entry("복숭아", List.of("복숭아")),
        Map.entry("토마토", List.of("토마토", "케첩")),
        Map.entry("아황산류", List.of("와인", "건포도", "말린 과일")),
        Map.entry("호두", List.of("호두")),
        Map.entry("닭고기", List.of("닭")),
        Map.entry("쇠고기", List.of("소고기", "쇠고기", "차돌", "우삼겹", "사골")),
        Map.entry("오징어", List.of("오징어")),
        Map.entry(
            "조개류",
            List.of("조개", "바지락", "홍합", "전복", "굴", "가리비", "꼬막", "재첩", "키조개")
        ),
        Map.entry("잣", List.of("잣"))
    );
    static final Set<String> DIET_TAGS = Set.of("채식", "비건", "저칼로리", "고단백", "글루텐프리");
    // Typical Korean seasonal produce by month, used for the "제철 레시피" lineup.
    static final List<String> SEASONAL = List.of(
        "시금치, 꼬막, 굴, 귤, 우엉",
        "냉이, 달래, 시금치, 바지락, 딸기",
        "냉이, 쑥, 달래, 주꾸미, 미나리",
        "두릅, 쑥, 바지락, 참나물, 키조개",
        "아스파라거스, 완두콩, 매실, 마늘종, 오징어",
        "감자, 애호박, 오이, 매실, 전복",
        "옥수수, 감자, 가지, 토마토, 복숭아",
        "옥수수, 가지, 오이, 깻잎, 전복",
        "버섯, 고구마, 전어, 대하, 배",
        "고구마, 버섯, 꽃게, 연근, 사과",
        "배추, 무, 굴, 연근, 우엉",
        "무, 배추, 굴, 꼬막, 대구"
    );
}
