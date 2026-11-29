package kr.hankki;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

/**
 * Natural Korean voice for cooking steps, made by the local Python service
 * (services/yolo, POST /tts) with edge-tts — Edge's neural read-aloud voices, no key.
 * edge-tts is unofficial and may stop working; the app then falls back to the device voice.
 * Every sentence is synthesized once and kept on disk, so replays cost nothing.
 * TTS_ENABLED=false turns it off.
 */
@RestController
class TtsApi {

    static final int MAX_TEXT = 600;
    private static final String RATE = "-4%";
    private final boolean on;
    private final String voice;
    private final URI service;
    private final String serviceKey;
    private final Path cache;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder()
        .version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofSeconds(5))
        .build();

    TtsApi(
        ObjectMapper json,
        @Value("${TTS_ENABLED:true}") boolean on,
        @Value("${TTS_VOICE:ko-KR-SunHiNeural}") String voice,
        @Value("${YOLO_URL:http://127.0.0.1:8001}") String serviceUrl,
        @Value("${YOLO_API_KEY:}") String serviceKey,
        @Value("${TTS_CACHE:.tts-cache}") String cache
    ) {
        if (!voice.matches("[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural")) throw new IllegalArgumentException(
            "TTS_VOICE must look like ko-KR-SunHiNeural"
        );
        this.json = json;
        this.on = on;
        this.voice = voice;
        this.service = URI.create(serviceUrl.replaceAll("/+$", "") + "/tts");
        this.serviceKey = serviceKey;
        this.cache = Path.of(cache);
    }

    boolean enabled() {
        return on;
    }

    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))
            );
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @GetMapping("/api/tts")
    ResponseEntity<byte[]> speak(@RequestParam(defaultValue = "") String text) throws IOException {
        String clean = text.strip().replaceAll("\\s+", " ");
        if (
            clean.isEmpty() ||
            clean.length() > MAX_TEXT ||
            clean.codePoints().anyMatch(Character::isISOControl)
        ) throw RecipeService.bad();
        if (!on) throw new ResponseStatusException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "자연스러운 음성 안내가 꺼져 있어요. 기기 음성으로 안내할게요."
        );
        Path file = cache.resolve(hash(voice + "|" + RATE + "|" + clean) + ".mp3");
        byte[] audio = Files.isRegularFile(file)
            ? Files.readAllBytes(file)
            : store(file, fetch(clean));
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType("audio/mpeg"))
            // Same text, same audio: let the browser keep it too.
            .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
            .header("X-Content-Type-Options", "nosniff")
            .body(audio);
    }

    private byte[] fetch(String text) {
        var builder = HttpRequest.newBuilder(service)
            .timeout(Duration.ofSeconds(25))
            .header("Content-Type", "application/json")
            .POST(
                HttpRequest.BodyPublishers.ofString(
                    json.writeValueAsString(Map.of("text", text, "voice", voice, "rate", RATE)),
                    StandardCharsets.UTF_8
                )
            );
        if (!serviceKey.isBlank()) builder.header("Authorization", "Bearer " + serviceKey);
        HttpResponse<byte[]> response;
        try {
            response = http.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        } catch (IOException e) {
            throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "음성 서버(npm run yolo)가 켜져 있는지 확인해주세요."
            );
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "요청이 중단됐어요.");
        }
        byte[] audio = response.body();
        if (
            response.statusCode() / 100 != 2 || audio.length < 100 || audio.length > 5 * 1024 * 1024
        ) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "음성을 만들지 못했어요.");
        return audio;
    }

    private byte[] store(Path file, byte[] audio) throws IOException {
        Files.createDirectories(cache);
        // Write then rename, so a half-written file is never served.
        Path temp = Files.createTempFile(cache, "tts-", ".tmp");
        try {
            Files.write(temp, audio);
            Files.move(
                temp,
                file,
                StandardCopyOption.REPLACE_EXISTING,
                StandardCopyOption.ATOMIC_MOVE
            );
        } finally {
            Files.deleteIfExists(temp);
        }
        return audio;
    }
}
