package kr.hankki;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Single-process MVP limits. Forwarded headers are trusted only for the configured number of
 * proxy hops (TRUSTED_PROXY_HOPS, default 0 = never), so a client cannot choose its own address.
 */
@Component
class RequestLimits extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RequestLimits.class);

    private static final Set<String> AI = Set.of(
        // Paid OpenAI routes only. /api/recognize runs local YOLO and is charged
        // through chargeAi() only when it falls back to OpenAI.
        "/api/recommend",
        "/api/video/recipe",
        "/api/video/analyze",
        "/api/explain",
        "/api/guide"
    );

    private record Bucket(long until, int count) {}

    private final Map<String, Bucket> buckets = new HashMap<>();
    private final int perIp;
    private final int total;
    private final int youtubePerIp;
    private final int youtubeTotal;
    private final int writePerMinute;
    private final int ttsPerIp;
    private final int proxyHops;
    private final AtomicBoolean loggedAddress = new AtomicBoolean();

    RequestLimits(
        @Value("${AI_REQUESTS_PER_HOUR:12}") int perIp,
        @Value("${AI_TOTAL_REQUESTS_PER_DAY:100}") int total,
        @Value("${YOUTUBE_REQUESTS_PER_HOUR:20}") int youtubePerIp,
        @Value("${YOUTUBE_TOTAL_REQUESTS_PER_DAY:60}") int youtubeTotal,
        @Value("${WRITE_REQUESTS_PER_MINUTE:60}") int writePerMinute,
        @Value("${TTS_REQUESTS_PER_HOUR:300}") int ttsPerIp,
        @Value("${TRUSTED_PROXY_HOPS:0}") int proxyHops
    ) {
        if (
            perIp < 1 ||
            total < 1 ||
            youtubePerIp < 1 ||
            youtubeTotal < 1 ||
            writePerMinute < 1 ||
            ttsPerIp < 1
        ) throw new IllegalArgumentException("Request limits must be positive");
        if (proxyHops < 0 || proxyHops > 5) throw new IllegalArgumentException(
            "TRUSTED_PROXY_HOPS must be between 0 and 5"
        );
        this.ttsPerIp = ttsPerIp;
        this.perIp = perIp;
        this.total = total;
        this.youtubePerIp = youtubePerIp;
        this.youtubeTotal = youtubeTotal;
        this.writePerMinute = writePerMinute;
        this.proxyHops = proxyHops;
    }

    private synchronized long limit(String key, int maximum, long duration) {
        long now = System.currentTimeMillis();
        buckets.entrySet().removeIf(e -> e.getValue().until() <= now);
        Bucket old = buckets.get(key);
        if (old != null && old.count() >= maximum) return Math.max(
            1,
            (old.until() - now + 999) / 1000
        );
        // Bound memory even if many different addresses reach the server.
        if (old == null && buckets.size() >= 20000) return 60;
        buckets.put(
            key,
            old == null ? new Bucket(now + duration, 1) : new Bucket(old.until(), old.count() + 1)
        );
        return 0;
    }

    private synchronized void refund(String key) {
        Bucket old = buckets.get(key);
        if (old != null && old.count() > 0) buckets.put(
            key,
            new Bucket(old.until(), old.count() - 1)
        );
    }

    /**
     * The visitor's address. Behind a hosting proxy (Render, Railway) every request arrives from
     * the proxy, so without TRUSTED_PROXY_HOPS all users would share one quota. Each trusted proxy
     * appends the address it received from to X-Forwarded-For, so the client is the entry that
     * many places from the right; anything further left was written by the client itself.
     */
    String clientIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        if (proxyHops == 0) return remote;
        String header = request.getHeader("X-Forwarded-For");
        String[] entries =
            header == null
                ? new String[0]
                : Arrays.stream(header.split(","))
                      .map(String::trim)
                      .filter(s -> !s.isEmpty())
                      .toArray(String[]::new);
        String client = entries.length >= proxyHops ? entries[entries.length - proxyHops] : remote;
        // Logged once so the hop count can be checked against the hosting logs after a deploy.
        if (loggedAddress.compareAndSet(false, true)) log.info(
            "Client address: remote {}, X-Forwarded-For [{}], {} trusted hop(s) -> {}",
            remote,
            header == null ? "" : header,
            proxyHops,
            client
        );
        return client.length() <= 64 ? client : remote;
    }

    /**
     * Charges the paid AI quota from inside a request whose route is not itself
     * an AI route, such as the OpenAI fallback of photo recognition.
     * Returns 0 when allowed, otherwise the seconds until the quota frees up.
     */
    long chargeAi(String ip) {
        long retry = limit("ai:" + ip, perIp, 3600000);
        if (retry > 0) return retry;
        retry = limit("ai:global", total, 86400000);
        // Blocked by the daily total: this visitor's hourly allowance was not really used.
        if (retry > 0) refund("ai:" + ip);
        return retry;
    }

    /** Gives back an AI charge for a request that ended before calling the AI. */
    void refundAi(String ip) {
        refund("ai:" + ip);
        refund("ai:global");
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain chain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        // API routes have no encoded/static path components or matrix parameters.
        // Reject ambiguous spellings before Spring decodes them into a paid route.
        if (
            path.contains("%") ||
            path.contains(";") ||
            path.contains("\\") ||
            path.contains("//") ||
            path.contains("/./") ||
            path.contains("/../")
        ) {
            response.setStatus(400);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"error\":\"잘못된 요청 경로예요.\"}");
            return;
        }
        boolean youtube = "GET".equals(request.getMethod()) && path.startsWith("/api/youtube/");
        // Voice clips are cached; this per-IP cap only stops runaway use of edge-tts.
        boolean tts = "GET".equals(request.getMethod()) && path.equals("/api/tts");
        if (
            (!"POST".equals(request.getMethod()) && !youtube && !tts) || !path.startsWith("/api/")
        ) {
            chain.doFilter(request, response);
            return;
        }
        String ip = clientIp(request);
        long retry = tts
            ? limit("tts:" + ip, ttsPerIp, 3600000)
            : youtube
              ? limit("youtube:" + ip, youtubePerIp, 3600000)
              : limit("write:" + ip, writePerMinute, 60000);
        boolean chargedAi = false;
        if (tts) {
            // No further buckets apply to voice.
        } else if (retry == 0 && youtube) retry = limit("youtube:global", youtubeTotal, 86400000);
        else if (retry == 0 && AI.contains(path)) {
            retry = chargeAi(ip);
            chargedAi = retry == 0;
        } else if (retry == 0 && path.matches("/api/recipes/[^/]+/view")) {
            retry = limit("view:" + ip + ":" + path, 1, 1800000);
        } else if (
            retry == 0 && path.matches("/api/recipes/[^/]+/reviews|/api/community/posts/[^/]+/like")
        ) {
            // Allow undo, edits and multiple viewers behind one router. Share the
            // quota across targets so changing recipe/post IDs cannot bypass it.
            String action = path.endsWith("/like") ? "like:" : "review:";
            retry = limit(action + ip, 10, 60000);
        }
        if (retry > 0) {
            response.setStatus(429);
            response.setHeader("Retry-After", Long.toString(retry));
            response.setContentType("application/json;charset=UTF-8");
            response
                .getWriter()
                .write("{\"error\":\"요청이 많아요. 잠시 후 다시 시도해 주세요.\"}");
            return;
        }
        try {
            chain.doFilter(request, response);
        } finally {
            // Rejected input (400) is refused before any AI call, so it must not use up the quota.
            if (chargedAi && response.getStatus() == 400) refundAi(ip);
        }
    }
}
