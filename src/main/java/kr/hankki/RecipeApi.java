package kr.hankki;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/** HTTP boundary; generation, validation and video conversion live in RecipeService. */
@RestController
@RequestMapping("/api")
class RecipeApi {

    private final RecipeService recipes;
    private final YoloRecognition recognition;
    private final TtsApi tts;
    private final RequestLimits limits;
    private final IngredientNutrition ingredientNutrition;

    RecipeApi(
        RecipeService recipes,
        YoloRecognition recognition,
        TtsApi tts,
        RequestLimits limits,
        IngredientNutrition ingredientNutrition
    ) {
        this.limits = limits;
        this.ingredientNutrition = ingredientNutrition;
        this.recipes = recipes;
        this.recognition = recognition;
        this.tts = tts;
    }

    @GetMapping("/status")
    Map<?, ?> status() {
        var status = new java.util.LinkedHashMap<Object, Object>(recipes.status());
        status.put("ttsEnabled", tts.enabled());
        return status;
    }

    @PostMapping("/recognize")
    Map<?, ?> recognize(@RequestBody JsonNode body, HttpServletRequest request) {
        return recognition.recognize(body, limits.clientIp(request));
    }

    @PostMapping("/recognize/warm")
    Map<?, ?> warmRecognition() {
        recognition.warm();
        return Map.of("ok", true);
    }

    @PostMapping("/recommend")
    Map<?, ?> recommend(@RequestBody JsonNode body) throws IOException {
        return recipes.recommend(body);
    }

    @PostMapping("/recipes/match")
    Map<?, ?> match(@RequestBody JsonNode body) throws IOException {
        if (!(body instanceof ObjectNode input)) throw RecipeService.bad();
        return recipes.recommend(input.deepCopy().put("mode", "stored"));
    }

    @PostMapping("/recipes/nutrition")
    ObjectNode nutrition(@RequestBody JsonNode body) {
        if (
            !(body instanceof ObjectNode recipe) ||
            !recipe.path("ingredients").isArray() ||
            recipe.path("ingredients").size() > 60 ||
            !recipe.path("seasonings").isArray() ||
            recipe.path("seasonings").size() > 60 ||
            !RecipeService.number(recipe.path("servings"), 1, 12)
        ) throw RecipeService.bad();
        var result = recipe.deepCopy();
        ingredientNutrition.calculate(result);
        return result;
    }

    @PostMapping("/explain")
    JsonNode explain(@RequestBody JsonNode body) {
        return recipes.explain(body);
    }
}
