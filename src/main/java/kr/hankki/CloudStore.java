package kr.hankki;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Server data in Cloud Firestore, so it survives redeploys of a server without a lasting disk.
 *
 * Plain REST with a service-account token instead of the Firebase Admin SDK: the SDK and its gRPC
 * stack would cost a large part of a 512MB free instance. Each document holds one text field
 * ({@code json}) or one bytes field ({@code data}). The service account bypasses firestore.rules,
 * which keep these server collections closed to the app.
 *
 * Off unless FIREBASE_SERVICE_ACCOUNT (the key JSON itself, for hosting), or
 * FIREBASE_SERVICE_ACCOUNT_FILE (a path to it, for local runs), or FIRESTORE_EMULATOR_HOST with
 * FIREBASE_PROJECT_ID is set. Off, the server keeps everything in its local H2 files as before.
 */
@Component
class CloudStore {

    /** Firestore allows 1 MiB per document; leave room for the field name and metadata. */
    static final int MAX_BYTES = 1_000_000;
    private static final Logger log = LoggerFactory.getLogger(CloudStore.class);
    private static final String SCOPE = "https://www.googleapis.com/auth/datastore";

    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(10))
        .build();
    private final String documents;
    /** The Firebase project, from the key or FIREBASE_PROJECT_ID ("" when not configured). */
    private final String projectId;
    /** "projects/{id}/databases/(default)/documents/", the prefix of every document name. */
    private final String names;
    private final String emulator;
    private final String email;
    private final String tokenUri;
    private final PrivateKey key;
    private String token;
    private long tokenExpires;

    CloudStore(
        ObjectMapper json,
        @Value("${FIREBASE_SERVICE_ACCOUNT:}") String account,
        @Value("${FIREBASE_SERVICE_ACCOUNT_FILE:}") String accountFile,
        @Value("${FIRESTORE_EMULATOR_HOST:}") String emulator,
        @Value("${FIREBASE_PROJECT_ID:}") String projectId
    ) throws IOException {
        this.json = json;
        this.emulator = emulator.trim();
        String text =
            account.isBlank() && !accountFile.isBlank()
                ? Files.readString(Path.of(accountFile.trim()))
                : account;
        String project = projectId.trim();
        if (!text.isBlank()) {
            JsonNode credentials = json.readTree(text);
            if (project.isEmpty()) project = credentials.path("project_id").asString("");
            email = credentials.path("client_email").asString("");
            tokenUri = credentials
                .path("token_uri")
                .asString("https://oauth2.googleapis.com/token");
            key = privateKey(credentials.path("private_key").asString(""));
            if (email.isEmpty() || project.isEmpty()) throw new IllegalArgumentException(
                "FIREBASE_SERVICE_ACCOUNT must be a Firebase service-account key JSON"
            );
        } else {
            email = "";
            tokenUri = "";
            key = null;
        }
        boolean on = key != null || (!this.emulator.isEmpty() && !project.isEmpty());
        names = "projects/" + project + "/databases/(default)/documents/";
        this.projectId = project;
        documents = on
            ? (this.emulator.isEmpty()
                  ? "https://firestore.googleapis.com/v1"
                  : "http://" + this.emulator + "/v1") +
              "/projects/" +
              project +
              "/databases/(default)/documents/"
            : null;
        if (on) log.info(
            "Server data is kept in Cloud Firestore (project {}{})",
            project,
            this.emulator.isEmpty() ? "" : ", emulator " + this.emulator
        );
    }

    String projectId() {
        return projectId;
    }

    boolean enabled() {
        return documents != null;
    }

    private static PrivateKey privateKey(String pem) {
        try {
            String body = pem
                .replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "")
                .replaceAll("\\s", "");
            return KeyFactory.getInstance("RSA").generatePrivate(
                new PKCS8EncodedKeySpec(Base64.getDecoder().decode(body))
            );
        } catch (Exception e) {
            throw new IllegalArgumentException("Invalid service-account private key", e);
        }
    }

    /** OAuth access token from a signed JWT (RFC 7523), reused until shortly before it expires. */
    private synchronized String token() throws IOException {
        if (!emulator.isEmpty()) return "owner";
        long now = System.currentTimeMillis() / 1000;
        if (token != null && now < tokenExpires - 300) return token;
        var encoder = Base64.getUrlEncoder().withoutPadding();
        String header = encoder.encodeToString(
            "{\"alg\":\"RS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8)
        );
        String claims = encoder.encodeToString(
            json.writeValueAsBytes(
                Map.of("iss", email, "scope", SCOPE, "aud", tokenUri, "iat", now, "exp", now + 3600)
            )
        );
        String unsigned = header + "." + claims;
        String assertion;
        try {
            var signer = Signature.getInstance("SHA256withRSA");
            signer.initSign(key);
            signer.update(unsigned.getBytes(StandardCharsets.UTF_8));
            assertion = unsigned + "." + encoder.encodeToString(signer.sign());
        } catch (Exception e) {
            throw new IOException("Could not sign the Firestore token request", e);
        }
        var response = send(
            HttpRequest.newBuilder(URI.create(tokenUri))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(
                    HttpRequest.BodyPublishers.ofString(
                        "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" +
                            assertion
                    )
                )
        );
        if (response.statusCode() != 200) throw new IOException(
            "Firestore sign-in failed: HTTP " + response.statusCode()
        );
        var body = json.readTree(response.body());
        token = body.path("access_token").asString("");
        tokenExpires = now + body.path("expires_in").asLong(3600);
        return token;
    }

    private HttpResponse<String> send(HttpRequest.Builder request) throws IOException {
        try {
            return http.send(
                request.timeout(Duration.ofSeconds(20)).build(),
                HttpResponse.BodyHandlers.ofString()
            );
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Firestore request interrupted", e);
        }
    }

    private HttpRequest.Builder request(String collection, String id) throws IOException {
        return HttpRequest.newBuilder(
            URI.create(
                documents +
                    collection +
                    "/" +
                    URLEncoder.encode(id, StandardCharsets.UTF_8).replace("+", "%20")
            )
        ).header("Authorization", "Bearer " + token());
    }

    private JsonNode get(String collection, String id) throws IOException {
        var response = send(request(collection, id).GET());
        if (response.statusCode() == 404) return null;
        check(response, "read");
        return json.readTree(response.body()).path("fields");
    }

    private void put(String collection, String id, Map<String, Object> field) throws IOException {
        var body = json.writeValueAsString(Map.of("fields", field));
        check(
            send(
                request(collection, id)
                    .header("Content-Type", "application/json")
                    .method("PATCH", HttpRequest.BodyPublishers.ofString(body))
            ),
            "write"
        );
    }

    private static void check(HttpResponse<String> response, String action) throws IOException {
        if (response.statusCode() / 100 != 2) throw new IOException(
            "Firestore " +
                action +
                " failed: HTTP " +
                response.statusCode() +
                " " +
                response.body().substring(0, Math.min(300, response.body().length()))
        );
    }

    String readText(String collection, String id) throws IOException {
        var fields = get(collection, id);
        return fields == null ? null : fields.path("json").path("stringValue").asString(null);
    }

    void writeText(String collection, String id, String text) throws IOException {
        if (text.length() > MAX_BYTES) throw new IOException(
            "Document too large for Firestore: " + collection + "/" + id
        );
        put(collection, id, Map.of("json", Map.of("stringValue", text)));
    }

    byte[] readBytes(String collection, String id) throws IOException {
        var fields = get(collection, id);
        if (fields == null) return null;
        return Base64.getDecoder().decode(fields.path("data").path("bytesValue").asString(""));
    }

    void writeBytes(String collection, String id, byte[] bytes) throws IOException {
        if (bytes.length > MAX_BYTES) throw new IOException(
            "File too large for Firestore: " + collection + "/" + id
        );
        put(
            collection,
            id,
            Map.of("data", Map.of("bytesValue", Base64.getEncoder().encodeToString(bytes)))
        );
    }

    /** Many text documents at once (first start fills ~1,200 catalog entries): 500 per request. */
    void writeTexts(String collection, Map<String, String> texts) throws IOException {
        var pending = new java.util.ArrayList<Map<String, Object>>();
        for (var entry : texts.entrySet()) {
            if (entry.getValue().length() > MAX_BYTES) throw new IOException(
                "Document too large for Firestore: " + collection + "/" + entry.getKey()
            );
            pending.add(
                Map.of(
                    "update",
                    Map.of(
                        "name",
                        names + collection + "/" + entry.getKey(),
                        "fields",
                        Map.of("json", Map.of("stringValue", entry.getValue()))
                    )
                )
            );
        }
        // Small batches, a few at a time: one 500-document request outlasted the timeout on a
        // slow free instance. Each batch gets one retry.
        var bodies = new java.util.ArrayList<String>();
        for (int i = 0; i < pending.size(); i += BATCH) bodies.add(
            json.writeValueAsString(
                Map.of("writes", pending.subList(i, Math.min(i + BATCH, pending.size())))
            )
        );
        for (int i = 0; i < bodies.size(); i += PARALLEL) {
            var group = bodies.subList(i, Math.min(i + PARALLEL, bodies.size()));
            var calls = new java.util.ArrayList<
                java.util.concurrent.CompletableFuture<HttpResponse<String>>
            >();
            for (String body : group) calls.add(batchWrite(body));
            for (int j = 0; j < calls.size(); j++) {
                HttpResponse<String> response;
                try {
                    response = calls.get(j).join();
                } catch (java.util.concurrent.CompletionException first) {
                    try {
                        response = batchWrite(group.get(j)).join();
                    } catch (java.util.concurrent.CompletionException second) {
                        throw new IOException("Firestore batch write failed", second.getCause());
                    }
                }
                check(response, "batch write");
                for (var status : json.readTree(response.body()).path("status"))
                    if (status.path("code").asInt(0) != 0) throw new IOException(
                        "Firestore batch write failed: " + status.path("message").asString("")
                    );
            }
        }
    }

    private static final int BATCH = 100;
    private static final int PARALLEL = 4;

    private java.util.concurrent.CompletableFuture<HttpResponse<String>> batchWrite(
        String body
    ) throws IOException {
        return http.sendAsync(
            HttpRequest.newBuilder(
                URI.create(documents.substring(0, documents.length() - 1) + ":batchWrite")
            )
                .header("Authorization", "Bearer " + token())
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(90))
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(),
            HttpResponse.BodyHandlers.ofString()
        );
    }

    void delete(String collection, String id) throws IOException {
        var response = send(request(collection, id).DELETE());
        if (response.statusCode() != 404) check(response, "delete");
    }

    /** Every text document of a collection, id to text, read in pages. */
    Map<String, String> readAll(String collection) throws IOException {
        var result = new LinkedHashMap<String, String>();
        String page = "";
        do {
            var response = send(
                HttpRequest.newBuilder(
                    URI.create(
                        documents +
                            collection +
                            "?pageSize=300" +
                            (page.isEmpty()
                                ? ""
                                : "&pageToken=" + URLEncoder.encode(page, StandardCharsets.UTF_8))
                    )
                )
                    .header("Authorization", "Bearer " + token())
                    .GET()
            );
            check(response, "list");
            var body = json.readTree(response.body());
            for (var document : body.path("documents")) {
                String name = document.path("name").asString("");
                result.put(
                    name.substring(name.lastIndexOf('/') + 1),
                    document.path("fields").path("json").path("stringValue").asString("")
                );
            }
            page = body.path("nextPageToken").asString("");
        } while (!page.isEmpty());
        return result;
    }

    /** A Firestore collection name for a storage directory, e.g. "/data/recipe-stats" -> "server_recipe-stats". */
    static String collection(String prefix, Path directory) {
        String name = directory.toAbsolutePath().normalize().getFileName().toString();
        return prefix + "_" + name.replaceAll("^\\.+", "").replaceAll("[^A-Za-z0-9_-]", "_");
    }
}
