package org.digestjournal.mobile;

import org.json.JSONObject;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

final class Invitation {
    final URI server;
    private final String code;

    Invitation(String link) {
        URI url = URI.create(link.trim());
        String fragment = url.getRawFragment();
        if (link.length() > 400 || !"https".equals(url.getScheme()) || url.getHost() == null
                || url.getRawUserInfo() != null || url.getRawQuery() != null
                || !url.getRawPath().endsWith("/") || !url.equals(url.normalize())
                || fragment == null || !fragment.matches("digest-pair=[A-Za-z0-9_-]{43}")) {
            throw new IllegalArgumentException();
        }
        server = url.resolve(".");
        code = fragment.substring("digest-pair=".length());
    }

    String redeem() throws Exception {
        HttpsURLConnection request = (HttpsURLConnection) server.resolve("api/phones/pair").toURL().openConnection();
        try {
            request.setInstanceFollowRedirects(false);
            request.setUseCaches(false);
            request.setConnectTimeout(15000);
            request.setReadTimeout(15000);
            request.setRequestMethod("POST");
            request.setRequestProperty("Content-Type", "application/json");
            byte[] body = new JSONObject().put("server", server.toString()).put("code", code)
                    .put("platform", "Android").toString().getBytes(StandardCharsets.UTF_8);
            request.setDoOutput(true);
            request.setFixedLengthStreamingMode(body.length);
            try (var stream = request.getOutputStream()) { stream.write(body); }
            if (request.getResponseCode() != 200) return null;
            String cookie = request.getHeaderField("Set-Cookie");
            if (cookie == null || !cookie.matches("__Secure-digest-phone=[A-Za-z0-9_-]{43};.*")) return null;
            // Only accept a host-only cookie with the expected attributes.
            boolean secure = false, httpOnly = false, path = false;
            for (String part : cookie.split(";")) {
                String attribute = part.trim();
                if (attribute.equalsIgnoreCase("Secure")) secure = true;
                if (attribute.equalsIgnoreCase("HttpOnly")) httpOnly = true;
                if (attribute.equals("Path=" + server.getRawPath())) path = true;
                if (attribute.regionMatches(true, 0, "Domain=", 0, 7)) return null;
            }
            return secure && httpOnly && path ? cookie : null;
        } finally { request.disconnect(); }
    }
}
