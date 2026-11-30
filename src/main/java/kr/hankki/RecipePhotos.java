package kr.hankki;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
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
    /** Photos, their descriptions and starter markers: Firestore when on, else the directory. */
    private final ServerFiles.Folder files;
    private final String starterQuality;
    private final Object[] locks = new Object[64];

    RecipePhotos(
        OpenAi ai,
        ServerFiles serverFiles,
        @Value("${RECIPE_PHOTO_STORAGE:.recipe-photos}") String directory,
        @Value("${STARTER_PHOTO_QUALITY:high}") String starterQuality
    ) {
        this.ai = ai;
        this.files = serverFiles.at(Path.of(directory));
        this.starterQuality = starterQuality;
        Arrays.setAll(locks, i -> new Object());
    }

    UUID register(JsonNode recipe) throws IOException {
        var id = UUID.randomUUID();
        files.write(id + ".json", describe(recipe).getBytes(StandardCharsets.UTF_8));
        return id;
    }

    /** Fixed-id photo for a starter recipe; the `.starter` marker selects the high-quality style. */
    void registerStarter(UUID id, JsonNode recipe) throws IOException {
        if (!files.exists(id + ".json")) files.write(
            id + ".json",
            describe(recipe).getBytes(StandardCharsets.UTF_8)
        );
        if (!files.exists(id + ".starter")) files.write(id + ".starter", new byte[0]);
    }

    boolean exists(UUID id) throws IOException {
        return files.exists(id + ".jpg");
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

    /** Generates the photo once and keeps it; later calls only read it. */
    byte[] ensure(UUID id) throws IOException {
        synchronized (locks[Math.floorMod(id.hashCode(), locks.length)]) {
            byte[] image = files.read(id + ".jpg");
            if (image != null) return image;
            byte[] description = files.read(id + ".json");
            if (description == null) throw new ResponseStatusException(
                HttpStatus.NOT_FOUND,
                "사진을 찾을 수 없어요."
            );
            String text = new String(description, StandardCharsets.UTF_8);
            byte[] bytes = files.exists(id + ".starter")
                ? ai.photo(text, starterQuality, STARTER_STYLE)
                : ai.photo(text);
            bytes = ServerFiles.fit(new Upload("image/jpeg", bytes), CloudStore.MAX_BYTES).bytes();
            files.write(id + ".jpg", bytes);
            return bytes;
        }
    }

    @GetMapping(value = "/api/recipe-photos/{id}", produces = MediaType.IMAGE_JPEG_VALUE)
    ResponseEntity<byte[]> image(@PathVariable UUID id) throws IOException {
        return ResponseEntity.ok()
            .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS))
            .body(ensure(id));
    }
}
