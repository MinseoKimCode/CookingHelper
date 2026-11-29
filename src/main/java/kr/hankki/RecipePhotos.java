package kr.hankki;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@RestController
class RecipePhotos {

    // Bundled starter recipes are shown to everyone, so they get a high-quality, styled photo.
    private static final String STARTER_STYLE =
        "한국 가정식 요리 잡지에 실릴 법한 고급스러운 음식 사진. 완성된 요리 한 그릇을 45도 위에서 촬영하고, " +
        "자연광이 드는 밝은 나무 식탁 위에 어울리는 그릇과 수저를 두고, 배경은 부드럽게 흐리게, 김이나 윤기처럼 " +
        "먹음직스러운 디테일을 살리세요.";
    private final OpenAi ai;
    private final Path directory;
    private final String starterQuality;
    private final Object[] locks = new Object[64];

    RecipePhotos(
        OpenAi ai,
        @Value("${RECIPE_PHOTO_STORAGE:.recipe-photos}") String directory,
        @Value("${STARTER_PHOTO_QUALITY:high}") String starterQuality
    ) {
        this.ai = ai;
        this.directory = Path.of(directory);
        this.starterQuality = starterQuality;
        Arrays.setAll(locks, i -> new Object());
    }

    UUID register(JsonNode recipe) throws IOException {
        var id = UUID.randomUUID();
        Files.createDirectories(directory);
        Files.writeString(
            directory.resolve(id + ".json"),
            describe(recipe),
            StandardOpenOption.CREATE_NEW
        );
        return id;
    }

    /** Fixed-id photo for a starter recipe; the `.starter` marker selects the high-quality style. */
    void registerStarter(UUID id, JsonNode recipe) throws IOException {
        Files.createDirectories(directory);
        Path description = directory.resolve(id + ".json");
        if (!Files.exists(description)) Files.writeString(description, describe(recipe));
        Path marker = directory.resolve(id + ".starter");
        if (!Files.exists(marker)) Files.createFile(marker);
    }

    boolean exists(UUID id) {
        return Files.exists(directory.resolve(id + ".jpg"));
    }

    private String describe(JsonNode recipe) {
        return ai.json.writeValueAsString(
            Map.of(
                "요리",
                recipe.path("name"),
                "재료",
                recipe.path("ingredients"),
                "조리법",
                recipe.path("steps")
            )
        );
    }

    /** Generates the photo once and keeps it on disk; later calls only read the file. */
    Path ensure(UUID id) throws IOException {
        Path image = directory.resolve(id + ".jpg");
        synchronized (locks[Math.floorMod(id.hashCode(), locks.length)]) {
            if (!Files.exists(image)) {
                Path description = directory.resolve(id + ".json");
                if (!Files.exists(description)) throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "사진을 찾을 수 없어요."
                );
                byte[] bytes = Files.exists(directory.resolve(id + ".starter"))
                    ? ai.photo(Files.readString(description), starterQuality, STARTER_STYLE)
                    : ai.photo(Files.readString(description));
                Path temp = Files.createTempFile(directory, "image-", ".tmp");
                try {
                    Files.write(temp, bytes);
                    Files.move(temp, image, StandardCopyOption.ATOMIC_MOVE);
                } finally {
                    Files.deleteIfExists(temp);
                }
            }
        }
        return image;
    }

    @GetMapping(value = "/api/recipe-photos/{id}", produces = MediaType.IMAGE_JPEG_VALUE)
    ResponseEntity<byte[]> image(@PathVariable UUID id) throws IOException {
        return ResponseEntity.ok()
            .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS))
            .body(Files.readAllBytes(ensure(id)));
    }
}
