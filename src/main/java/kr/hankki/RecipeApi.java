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

    RecipeApi(
        RecipeService recipes,
        YoloRecognition recognition,
        TtsApi tts,
        RequestLimits limits
    ) {
        this.limits = limits;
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

    @PostMapping("/recommend")
    Map<?, ?> recommend(@RequestBody JsonNode body) throws IOException {
        return recipes.recommend(body);
    }

    @PostMapping("/recipes/match")
    Map<?, ?> match(@RequestBody JsonNode body) throws IOException {
        if (!(body instanceof ObjectNode input)) throw RecipeService.bad();
        return recipes.recommend(input.deepCopy().put("mode", "stored"));
    }

    @PostMapping("/explain")
    JsonNode explain(@RequestBody JsonNode body) {
        return recipes.explain(body);
    }
}
