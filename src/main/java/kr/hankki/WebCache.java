package kr.hankki;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Without a Cache-Control header browsers keep reusing an old index.html for a while after a
 * deploy, and with it the old app bundle. Pages are revalidated on every visit; the bundle and
 * assets under /_expo/static and /assets carry a content hash, so they are cached for good.
 */
@Component
class WebCache extends OncePerRequestFilter {

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain chain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean read = "GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod());
        if (read && !path.startsWith("/api/")) {
            if (path.startsWith("/_expo/static/") || path.startsWith("/assets/")) response.setHeader(
                "Cache-Control",
                "public, max-age=31536000, immutable"
            );
            else if (path.equals("/") || path.endsWith(".html")) response.setHeader(
                "Cache-Control",
                "no-cache"
            );
        }
        chain.doFilter(request, response);
    }
}
