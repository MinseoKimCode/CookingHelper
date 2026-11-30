package kr.hankki;

import jakarta.servlet.http.HttpServletRequest;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.PublicKey;
import java.security.Signature;
import java.security.cert.CertificateFactory;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Who is signed in, from the Firebase ID token the app sends as "Authorization: Bearer ...".
 *
 * Checked the way Firebase documents for servers without the Admin SDK: RS256 signature against
 * Google's published keys (cached as long as Google says), audience and issuer of this project,
 * not expired, and a subject. With FIREBASE_AUTH_EMULATOR_HOST set (local tests) the emulator's
 * unsigned tokens are accepted instead. Without a Firebase project nobody is signed in.
 */
@Component
class FirebaseTokens {

    private static final Logger log = LoggerFactory.getLogger(FirebaseTokens.class);

    private static final Pattern MAX_AGE = Pattern.compile("max-age=(\\d+)");

    private final ObjectMapper json;
    private final String project;
    private final boolean emulator;
    /** Google's public keys for Firebase ID tokens (configurable only for tests). */
    private final String keysUrl;
    private final HttpClient http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(5))
        .build();
    private Map<String, PublicKey> keys = Map.of();
    private long keysExpire;

    FirebaseTokens(
        ObjectMapper json,
        CloudStore cloud,
        @Value("${FIREBASE_AUTH_EMULATOR_HOST:}") String emulatorHost,
        @Value(
            "${FIREBASE_KEYS_URL:https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com}"
        ) String keysUrl
    ) {
        this.keysUrl = keysUrl;
        this.json = json;
        this.project = cloud.projectId();
        this.emulator = !emulatorHost.isBlank();
    }

    /** The signed-in user's id, or empty for an anonymous request or a bad token. */
    Optional<String> uid(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (
            project.isEmpty() || header == null || !header.startsWith("Bearer ")
        ) return Optional.empty();
        try {
            return Optional.ofNullable(verify(header.substring(7).trim()));
        } catch (Exception e) {
            log.debug("Rejected Firebase token: {}", e.getMessage());
            return Optional.empty();
        }
    }

    private String verify(String token) throws Exception {
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3) return null;
        var decoder = Base64.getUrlDecoder();
        JsonNode header = json.readTree(decoder.decode(parts[0]));
        JsonNode claims = json.readTree(decoder.decode(parts[1]));
        if (!emulator) {
            if (!"RS256".equals(header.path("alg").asString(""))) return null;
            PublicKey key = key(header.path("kid").asString(""));
            if (key == null) return null;
            var signer = Signature.getInstance("SHA256withRSA");
            signer.initVerify(key);
            signer.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
            if (!signer.verify(decoder.decode(parts[2]))) return null;
        }
        long now = System.currentTimeMillis() / 1000;
        String sub = claims.path("sub").asString("");
        if (
            !project.equals(claims.path("aud").asString("")) ||
            !("https://securetoken.google.com/" + project).equals(
                claims.path("iss").asString("")
            ) ||
            claims.path("exp").asLong(0) <= now ||
            claims.path("iat").asLong(Long.MAX_VALUE) > now + 300 ||
            sub.isEmpty() ||
            sub.length() > 128
        ) return null;
        return sub;
    }

    private synchronized PublicKey key(String kid) throws Exception {
        if (System.currentTimeMillis() >= keysExpire || !keys.containsKey(kid)) refresh();
        return keys.get(kid);
    }

    private void refresh() throws Exception {
        var response = http.send(
            HttpRequest.newBuilder(URI.create(keysUrl))
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build(),
            HttpResponse.BodyHandlers.ofString()
        );
        if (response.statusCode() != 200) throw new IllegalStateException(
            "Google key list: HTTP " + response.statusCode()
        );
        var certificates = CertificateFactory.getInstance("X.509");
        var next = new HashMap<String, PublicKey>();
        for (var entry : json.readTree(response.body()).properties())
            next.put(
                entry.getKey(),
                certificates
                    .generateCertificate(
                        new ByteArrayInputStream(
                            entry.getValue().asString().getBytes(StandardCharsets.US_ASCII)
                        )
                    )
                    .getPublicKey()
            );
        long maxAge = response
            .headers()
            .firstValue("Cache-Control")
            .map(MAX_AGE::matcher)
            .filter(java.util.regex.Matcher::find)
            .map(m -> Long.parseLong(m.group(1)))
            .orElse(3600L);
        keys = next;
        keysExpire = System.currentTimeMillis() + maxAge * 1000;
    }
}
