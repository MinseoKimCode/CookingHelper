package kr.hankki;

import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Files the server keeps (photos, photo descriptions). With {@link CloudStore} on, Firestore holds
 * them so they survive redeploys, and the storage directory is only a local cache; without it,
 * the directory holds them as before. Firebase Storage would need a paid plan, so a photo is one
 * Firestore document and must fit in about 1MB (see {@link #fit}).
 */
@Component
class ServerFiles {

    private final CloudStore cloud;

    ServerFiles(CloudStore cloud) {
        this.cloud = cloud;
    }

    Folder at(Path directory) {
        return new Folder(
            directory,
            cloud.enabled() ? cloud : null,
            CloudStore.collection("files", directory)
        );
    }

    boolean cloud() {
        return cloud.enabled();
    }

    static final class Folder {

        private final Path directory;
        private final CloudStore cloud;
        private final String collection;

        Folder(Path directory, CloudStore cloud, String collection) {
            this.directory = directory;
            this.cloud = cloud;
            this.collection = collection;
        }

        /** The file's bytes, or null if there is none. Cloud reads are cached on disk. */
        byte[] read(String name) throws IOException {
            Path file = directory.resolve(name);
            if (Files.exists(file)) return Files.readAllBytes(file);
            if (cloud == null) return null;
            byte[] bytes = cloud.readBytes(collection, name);
            if (bytes != null) cache(file, bytes);
            return bytes;
        }

        boolean exists(String name) throws IOException {
            return read(name) != null;
        }

        void write(String name, byte[] bytes) throws IOException {
            if (cloud != null) cloud.writeBytes(collection, name, bytes);
            cache(directory.resolve(name), bytes);
        }

        void delete(String name) throws IOException {
            if (cloud != null) cloud.delete(collection, name);
            Files.deleteIfExists(directory.resolve(name));
        }

        private void cache(Path file, byte[] bytes) throws IOException {
            Files.createDirectories(directory);
            Path temp = Files.createTempFile(directory, "file-", ".tmp");
            try {
                Files.write(temp, bytes);
                Files.move(
                    temp,
                    file,
                    StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING
                );
            } finally {
                Files.deleteIfExists(temp);
            }
        }
    }

    /**
     * A photo small enough for one Firestore document: larger ones are scaled down and saved as
     * JPEG. Photos from the app are already resized to 1440px, so this rarely runs.
     */
    static Upload fit(Upload photo, int max) throws IOException {
        if (photo.bytes().length <= max) return photo;
        BufferedImage source = ImageIO.read(new ByteArrayInputStream(photo.bytes()));
        if (source == null) throw new ResponseStatusException(
            HttpStatus.PAYLOAD_TOO_LARGE,
            "사진 용량을 1MB 이하로 줄여주세요."
        );
        double scale = Math.min(1, 1600.0 / Math.max(source.getWidth(), source.getHeight()));
        for (int attempt = 0; attempt < 8; attempt++, scale *= 0.8) {
            int width = Math.max(1, (int) Math.round(source.getWidth() * scale));
            int height = Math.max(1, (int) Math.round(source.getHeight() * scale));
            var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            var g = image.createGraphics();
            try {
                g.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION,
                    RenderingHints.VALUE_INTERPOLATION_BILINEAR
                );
                g.setColor(java.awt.Color.WHITE);
                g.fillRect(0, 0, width, height);
                g.drawImage(source, 0, 0, width, height, null);
            } finally {
                g.dispose();
            }
            byte[] bytes = jpeg(image, 0.82f);
            if (bytes.length <= max) return new Upload("image/jpeg", bytes);
        }
        throw new ResponseStatusException(
            HttpStatus.PAYLOAD_TOO_LARGE,
            "사진 용량을 1MB 이하로 줄여주세요."
        );
    }

    private static byte[] jpeg(BufferedImage image, float quality) throws IOException {
        var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        var out = new ByteArrayOutputStream();
        try (var stream = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(stream);
            var param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(quality);
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }
}
