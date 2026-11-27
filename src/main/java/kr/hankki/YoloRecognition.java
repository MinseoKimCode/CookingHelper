package kr.hankki;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Photos stay on the configured YOLO service; recognition never calls OpenAI. */
@Service
class YoloRecognition {

    private static final Map<String, String> INGREDIENTS = Map.of(
        "apple",
        "사과",
        "banana",
        "바나나",
        "carrot",
        "당근",
        "broccoli",
        "브로콜리",
        "orange",
        "오렌지"
    );
    private final ObjectMapper json;
    private final URI endpoint;
    private final String key;
    private final HttpClient http = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofSeconds(5))
        .build();

    YoloRecognition(
        ObjectMapper json,
        @Value("${YOLO_URL:http://127.0.0.1:8001}") String url,
        @Value("${YOLO_API_KEY:}") String key
    ) {
        this.json = json;
        this.key = key;
        this.endpoint = URI.create(url.replaceAll("/+$", "") + "/detect");
        if (
            !Set.of("http", "https").contains(endpoint.getScheme()) ||
            endpoint.getHost() == null ||
            endpoint.getUserInfo() != null ||
            endpoint.getQuery() != null ||
            endpoint.getFragment() != null
        ) throw new IllegalArgumentException("YOLO_URL must be an HTTP(S) service URL");
    }

    Map<String, Object> recognize(JsonNode body) {
        var photo = Upload.decode(body.path("image").asString(""), 5 * 1024 * 1024);
        var builder = HttpRequest.newBuilder(endpoint)
            .timeout(Duration.ofSeconds(90))
            .header("Content-Type", photo.mime())
            .POST(HttpRequest.BodyPublishers.ofByteArray(photo.bytes()));
        if (!key.isBlank()) builder.header("Authorization", "Bearer " + key);
        try {
            var response = http.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
            try (var stream = response.body()) {
                if (response.statusCode() == 413) throw new ResponseStatusException(
                    HttpStatus.PAYLOAD_TOO_LARGE,
                    "사진의 크기나 해상도를 줄여주세요."
                );
                if (
                    response.statusCode() == 400 ||
                    response.statusCode() == 415 ||
                    response.statusCode() == 422
                ) throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "사진을 읽을 수 없어요. 다른 사진을 선택해주세요."
                );
                if (response.statusCode() / 100 != 2) throw unavailable();
                byte[] bytes = stream.readNBytes(128 * 1024 + 1);
                if (bytes.length > 128 * 1024) throw invalid();
                return validated(json.readTree(new String(bytes, StandardCharsets.UTF_8)));
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } catch (tools.jackson.core.JacksonException e) {
            throw invalid();
        } catch (IOException e) {
            throw unavailable();
        }
    }

    private Map<String, Object> validated(JsonNode result) {
        if (result == null || !result.isObject()) throw invalid();
        var image = result.path("image");
        if (
            !RecipeService.number(image.path("width"), 1, 10000) ||
            !RecipeService.number(image.path("height"), 1, 10000) ||
            (long) image.path("width").asInt() * image.path("height").asInt() > 25000000 ||
            !result.path("detections").isArray() ||
            result.path("detections").size() > 40
        ) throw invalid();
        var detections = new ArrayList<Map<String, Object>>();
        var ingredients = new LinkedHashSet<String>();
        for (var row : result.path("detections")) {
            String label = row.path("label").asString("");
            if (!INGREDIENTS.containsKey(label)) continue;
            double confidence = row.path("confidence").asDouble(-1);
            var box = row.path("box");
            if (
                !row.path("confidence").isNumber() ||
                !Double.isFinite(confidence) ||
                confidence < 0 ||
                confidence > 1 ||
                !box.isArray() ||
                box.size() != 4
            ) throw invalid();
            for (var point : box)
                if (
                    !point.isNumber() ||
                    !Double.isFinite(point.asDouble()) ||
                    point.asDouble() < 0 ||
                    point.asDouble() > 1
                ) throw invalid();
            if (
                box.get(0).asDouble() >= box.get(2).asDouble() ||
                box.get(1).asDouble() >= box.get(3).asDouble()
            ) throw invalid();
            String name = INGREDIENTS.get(label);
            ingredients.add(name);
            detections.add(
                Map.of(
                    "name",
                    name,
                    "label",
                    label,
                    "confidence",
                    confidence,
                    "box",
                    List.of(
                        box.get(0).asDouble(),
                        box.get(1).asDouble(),
                        box.get(2).asDouble(),
                        box.get(3).asDouble()
                    )
                )
            );
        }
        return Map.of(
            "provider",
            "yolo",
            "ingredients",
            ingredients,
            "detections",
            detections,
            "image",
            Map.of("width", image.path("width").asInt(), "height", image.path("height").asInt())
        );
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "사진 인식 서버에 연결할 수 없어요. YOLO 서버 실행 상태를 확인해주세요."
        );
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(
            HttpStatus.BAD_GATEWAY,
            "사진 인식 결과를 읽을 수 없어요. 잠시 후 다시 시도해주세요."
        );
    }
}
