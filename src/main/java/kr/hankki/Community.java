package kr.hankki;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.*;
import tools.jackson.databind.node.*;

@RestController
@RequestMapping("/api/community/posts")
class Community {

    private static final String ID = "[0-9]{13}-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
    private final Path directory;
    /** Post photos: Firestore when it is on (local disk as cache), else the storage directory. */
    private final ServerFiles.Folder files;
    private final ObjectMapper json;
    private final DocumentDatabase database;
    /** Viewer IDs are made by the client, so likes per network address are capped per post. */
    static final int LIKES_PER_ADDRESS = 3;
    private final Moderation moderation;
    private final RequestLimits limits;
    /** Posts and comments written while signed in belong to that account on every device. */
    private final FirebaseTokens tokens;

    Community(
        ObjectMapper json,
        DocumentDatabase database,
        Moderation moderation,
        RequestLimits limits,
        ServerFiles serverFiles,
        FirebaseTokens tokens,
        @Value("${COMMUNITY_STORAGE:.community}") String directory
    ) {
        this.tokens = tokens;
        this.limits = limits;
        this.json = json;
        this.database = database;
        this.moderation = moderation;
        this.directory = Path.of(directory);
        this.files = serverFiles.at(this.directory);
    }

    private DocumentDatabase.Store store() throws IOException {
        return database.open(directory, ID);
    }

    private ObjectNode read(String id) throws IOException {
        if (!id.matches(ID)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var post = store().read(id);
        if (post == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return post;
    }

    private void save(ObjectNode post) throws IOException {
        store().save(post.path("id").asString(), post);
    }

    /** The signed-in account of this request, checked once per request. */
    private String uid() {
        var attributes =
            org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        if (
            !(attributes instanceof
                org.springframework.web.context.request.ServletRequestAttributes servlet)
        ) return "";
        var request = servlet.getRequest();
        if (request.getAttribute("hankki.uid") instanceof String cached) return cached;
        String uid = tokens.uid(request).orElse("");
        request.setAttribute("hankki.uid", uid);
        return uid;
    }

    private boolean ownedByAccount(JsonNode resource) {
        String uid = uid();
        return !uid.isEmpty() && uid.equals(resource.path("ownerUid").asString(""));
    }

    /** The author's account, or the device that holds the post's owner token. */
    private void requireOwner(JsonNode resource, JsonNode body) {
        if (!ownedByAccount(resource)) Ownership.require(resource, body);
    }

    private ObjectNode view(ObjectNode post, String viewer, boolean detail) {
        var result = post.deepCopy();
        result.remove("ownerHash");
        result.remove("likeSources");
        result.put("mine", ownedByAccount(post));
        result.remove("ownerUid");
        for (var item : result.path("comments")) {
            ((ObjectNode) item).put("mine", ownedByAccount(item));
            ((ObjectNode) item).remove("ownerHash");
            ((ObjectNode) item).remove("ownerUid");
        }
        var likes = result.remove("likes");
        boolean liked = false;
        for (var like : likes) if (like.asString().equals(viewer)) liked = true;
        result
            .put("liked", liked)
            .put("likeCount", likes.size())
            .put("commentCount", result.path("comments").size());
        if (!detail) result.remove("comments");
        if (result.remove("mime") != null) result.put(
            "image",
            "/api/community/posts/" + post.get("id").asString() + "/image"
        );
        else result.putNull("image");
        return result;
    }

    @GetMapping
    ObjectNode feed(
        @RequestParam(required = false) String viewer,
        @RequestParam(required = false) String cursor
    ) throws IOException {
        var result = json.createObjectNode();
        var posts = result.putArray("posts");
        result.putNull("nextCursor");
        var ids = store().ids(cursor, 21);
        for (String id : ids.stream().limit(20).toList()) posts.add(view(read(id), viewer, false));
        if (ids.size() > 20) result.put("nextCursor", ids.get(19));
        return result;
    }

    @GetMapping("/{id}")
    ObjectNode detail(
        @PathVariable String id,
        @RequestParam(required = false) String viewer
    ) throws IOException {
        return view(read(id), viewer, true);
    }

    @GetMapping("/{id}/image")
    ResponseEntity<byte[]> image(@PathVariable String id) throws IOException {
        var mime = read(id).path("mime").asString("");
        if (mime.isEmpty()) throw new ResponseStatusException(
            HttpStatus.NOT_FOUND,
            "사진을 찾을 수 없어요."
        );
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(mime))
            .header("X-Content-Type-Options", "nosniff")
            .body(storedPhoto(id + ".image"));
    }

    private byte[] storedPhoto(String name) throws IOException {
        byte[] bytes = files.read(name);
        if (bytes == null) throw new ResponseStatusException(
            HttpStatus.NOT_FOUND,
            "사진을 찾을 수 없어요."
        );
        return bytes;
    }

    private String field(JsonNode data, String key, int limit) {
        var value = data.path(key);
        if (
            !value.isString() ||
            value.asString().isBlank() ||
            value.asString().trim().length() > limit
        ) throw new ResponseStatusException(
            HttpStatus.BAD_REQUEST,
            "게시글 입력 내용을 확인해주세요."
        );
        return value.asString().trim();
    }

    private String viewer(JsonNode data) {
        String value = field(data, "viewer", 36);
        if (
            !value.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
        ) throw RecipeService.bad();
        return value;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    synchronized ObjectNode create(@RequestBody JsonNode data) throws IOException {
        String id = System.currentTimeMillis() + "-" + UUID.randomUUID();
        var post = json
            .createObjectNode()
            .put("id", id)
            .put("createdAt", Instant.now().toString())
            .put("revision", 0)
            .put("author", field(data, "author", 24))
            .put("title", field(data, "title", 80))
            .put("content", field(data, "content", 1200));
        String ownerToken = Ownership.issue();
        post.put("ownerHash", Ownership.hash(ownerToken));
        if (!uid().isEmpty()) post.put("ownerUid", uid());
        post.putArray("likes");
        post.putArray("comments");
        String image = id + ".image";
        var upload = data.path("image");
        boolean photo =
            !upload.isMissingNode() && !upload.isNull() && !upload.asString("").isEmpty();
        if (photo) {
            var decoded = ServerFiles.fit(
                Upload.decode(upload.asString(), 2 * 1024 * 1024),
                CloudStore.MAX_BYTES
            );
            files.write(image, decoded.bytes());
            post.put("mime", decoded.mime());
        }
        try {
            save(post);
        } catch (IOException e) {
            if (photo) files.delete(image);
            throw e;
        }
        return view(post, null, false).put("ownerToken", ownerToken);
    }

    @PostMapping("/{id}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    synchronized ObjectNode comment(
        @PathVariable String id,
        @RequestBody JsonNode data
    ) throws IOException {
        String viewer = viewer(data);
        var post = read(id);
        String ownerToken = Ownership.issue();
        String commentId = UUID.randomUUID().toString();
        var added = ((ArrayNode) post.get("comments"))
            .addObject()
            .put("ownerHash", Ownership.hash(ownerToken));
        if (!uid().isEmpty()) added.put("ownerUid", uid());
        added
            .put("id", commentId)
            .put("createdAt", Instant.now().toString())
            .put("author", field(data, "author", 24))
            .put("content", field(data, "content", 400));
        revise(post);
        return view(post, viewer, true)
            .put("ownerToken", ownerToken)
            .put("ownedCommentId", commentId);
    }

    @PostMapping("/{id}/like")
    synchronized ObjectNode like(
        @PathVariable String id,
        @RequestBody JsonNode data,
        HttpServletRequest request
    ) throws IOException {
        String viewer = viewer(data);
        if (!data.path("liked").isBoolean()) throw RecipeService.bad();
        var post = read(id);
        var likes = (ArrayNode) post.get("likes");
        int index = -1;
        for (int i = 0; i < likes.size(); i++) if (likes.get(i).asString().equals(viewer)) index =
            i;
        if (data.get("liked").asBoolean() != index >= 0) {
            // Which address each like came from, hashed per post and never sent to clients.
            var sources = post.has("likeSources")
                ? (ObjectNode) post.get("likeSources")
                : post.putObject("likeSources");
            if (index >= 0) {
                likes.remove(index);
                sources.remove(viewer);
            } else {
                String source = Ownership.hash("like:" + id + ":" + limits.clientIp(request));
                int fromSource = 0;
                for (var entry : sources.properties())
                    if (source.equals(entry.getValue().asString())) fromSource++;
                if (fromSource >= LIKES_PER_ADDRESS) throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "같은 네트워크에서 이 글에 누를 수 있는 좋아요를 모두 사용했어요."
                );
                likes.add(viewer);
                sources.put(viewer, source);
            }
            revise(post);
        }
        return view(post, viewer, true);
    }

    private void revise(ObjectNode post) throws IOException {
        post.put("revision", post.path("revision").asInt() + 1);
        save(post);
    }

    @PostMapping("/{id}/edit")
    synchronized ObjectNode edit(
        @PathVariable String id,
        @RequestBody JsonNode body
    ) throws IOException {
        var post = read(id);
        requireOwner(post, body);
        String title = field(body, "title", 80),
            content = field(body, "content", 1200);
        post.put("title", title).put("content", content).put("updatedAt", Instant.now().toString());
        revise(post);
        return view(post, body.path("viewer").asString(""), true);
    }

    @PostMapping("/{id}/delete")
    synchronized Map<String, Boolean> delete(
        @PathVariable String id,
        @RequestBody JsonNode body
    ) throws IOException {
        requireOwner(read(id), body);
        remove(id, "");
        return Map.of("deleted", true);
    }

    private ObjectNode findComment(ObjectNode post, String commentId) {
        for (var item : post.path("comments"))
            if (commentId.equals(item.path("id").asString())) return (ObjectNode) item;
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @PostMapping("/{id}/comments/{commentId}/edit")
    synchronized ObjectNode editComment(
        @PathVariable String id,
        @PathVariable String commentId,
        @RequestBody JsonNode body
    ) throws IOException {
        var post = read(id);
        var item = findComment(post, commentId);
        requireOwner(item, body);
        item.put("content", field(body, "content", 400)).put("updatedAt", Instant.now().toString());
        revise(post);
        return view(post, body.path("viewer").asString(""), true);
    }

    @PostMapping("/{id}/comments/{commentId}/delete")
    synchronized ObjectNode deleteComment(
        @PathVariable String id,
        @PathVariable String commentId,
        @RequestBody JsonNode body
    ) throws IOException {
        var post = read(id);
        requireOwner(findComment(post, commentId), body);
        removeComment(post, commentId);
        return view(post, body.path("viewer").asString(""), true);
    }

    private void removeComment(ObjectNode post, String commentId) throws IOException {
        var comments = (ArrayNode) post.get("comments");
        for (int i = comments.size() - 1; i >= 0; i--) if (
            commentId.equals(comments.get(i).path("id").asString())
        ) comments.remove(i);
        revise(post);
    }

    /**
     * Deleting an account takes its posts and comments with it (the app calls this before it
     * deletes the sign-in). Posts written before accounts existed belong to devices, not accounts.
     */
    @PostMapping("/mine/delete")
    synchronized Map<String, Integer> deleteMine() throws IOException {
        String uid = uid();
        if (uid.isEmpty()) throw new ResponseStatusException(
            HttpStatus.UNAUTHORIZED,
            "로그인이 필요해요."
        );
        int posts = 0,
            comments = 0;
        for (String id : store().ids(null, Integer.MAX_VALUE)) {
            var post = store().read(id);
            if (post == null) continue;
            if (uid.equals(post.path("ownerUid").asString(""))) {
                remove(id, "");
                posts++;
                continue;
            }
            var list = (ArrayNode) post.get("comments");
            int before = list.size();
            for (int i = list.size() - 1; i >= 0; i--) if (
                uid.equals(list.get(i).path("ownerUid").asString(""))
            ) list.remove(i);
            if (list.size() != before) {
                comments += before - list.size();
                revise(post);
            }
        }
        return Map.of("posts", posts, "comments", comments);
    }

    synchronized void remove(String id, String commentId) throws IOException {
        var post = read(id);
        if (!commentId.isEmpty()) {
            findComment(post, commentId);
            removeComment(post, commentId);
        } else {
            store().delete(id);
            files.delete(id + ".image");
        }
    }

    @PostMapping("/{id}/reports")
    Map<String, Boolean> reportPost(
        @PathVariable String id,
        @RequestBody JsonNode body
    ) throws IOException {
        read(id);
        moderation.submit("community", id, "", body);
        return Map.of("received", true);
    }

    @PostMapping("/{id}/comments/{commentId}/reports")
    Map<String, Boolean> reportComment(
        @PathVariable String id,
        @PathVariable String commentId,
        @RequestBody JsonNode body
    ) throws IOException {
        findComment(read(id), commentId);
        moderation.submit("community", id, commentId, body);
        return Map.of("received", true);
    }
}
