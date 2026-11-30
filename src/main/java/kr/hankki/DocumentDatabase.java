package kr.hankki;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Transactional embedded persistence; legacy JSON is imported once and left intact.
 *
 * With {@link CloudStore} on, Firestore holds the documents and H2 runs in memory as a working copy
 * and search index: filled from Firestore at start, and every write goes to Firestore before H2
 * commits. Without it, H2 keeps its files in the storage directory as before.
 */
@Component
class DocumentDatabase {

    private final ObjectMapper json;
    private final CloudStore cloud;
    private final Map<Path, Store> stores = new HashMap<>();

    DocumentDatabase(ObjectMapper json, CloudStore cloud) {
        this.json = json;
        this.cloud = cloud;
    }

    synchronized Store open(Path directory, String pattern) throws IOException {
        Path path = directory.toAbsolutePath().normalize();
        if (stores.containsKey(path)) return stores.get(path);
        try {
            Files.createDirectories(path);
            var connection = DriverManager.getConnection(
                cloud.enabled()
                    ? "jdbc:h2:mem:store-" + UUID.randomUUID()
                    : "jdbc:h2:file:" +
                          path.resolve("store").toString().replace('\\', '/') +
                          ";WRITE_DELAY=0"
            );
            try {
                Store store = new Store(
                    connection,
                    path,
                    pattern,
                    json,
                    cloud.enabled() ? cloud : null,
                    CloudStore.collection("server", path)
                );
                stores.put(path, store);
                return store;
            } catch (Exception e) {
                connection.close();
                throw e;
            }
        } catch (SQLException e) {
            throw new IOException("Database initialization failed", e);
        }
    }

    @PreDestroy
    synchronized void close() throws SQLException {
        for (var store : stores.values()) store.connection.close();
    }

    static class Store {

        private final Connection connection;
        private final ObjectMapper json;
        /** Firestore copy of this store, or null for local files only. */
        private final CloudStore cloud;
        private final String collection;
        /** Firestore writes held back during {@link #bulk}, sent together at its end. */
        private Map<String, String> deferred;

        Store(
            Connection connection,
            Path path,
            String pattern,
            ObjectMapper json,
            CloudStore cloud,
            String collection
        ) throws SQLException, IOException {
            this.connection = connection;
            this.json = json;
            this.cloud = cloud;
            this.collection = collection;
            try (var statement = connection.createStatement()) {
                statement.execute(
                    "CREATE TABLE IF NOT EXISTS documents (id VARCHAR(200) PRIMARY KEY, payload CLOB NOT NULL)"
                );
                statement.execute(
                    "CREATE TABLE IF NOT EXISTS migrations (version INT PRIMARY KEY)"
                );
            }
            if (cloud != null) {
                // The in-memory working copy starts from Firestore on every start.
                for (var document : cloud.readAll(collection).entrySet()) {
                    var node = json.readTree(document.getValue());
                    if (node instanceof ObjectNode object) saveDocument(document.getKey(), object);
                }
                // Legacy JSON files were imported into Firestore once already: never again.
                if (cloud.readText("server_meta", collection + "-legacy-import") != null) {
                    try (var statement = connection.createStatement()) {
                        statement.executeUpdate("INSERT INTO migrations VALUES (1)");
                    }
                }
            }
            try (
                var statement = connection.createStatement();
                var rows = statement.executeQuery("SELECT version FROM migrations WHERE version=1")
            ) {
                if (rows.next()) return;
            }
            connection.setAutoCommit(false);
            try {
                try (var files = Files.list(path)) {
                    for (Path file : files
                        .filter(p ->
                            p
                                .getFileName()
                                .toString()
                                .matches(pattern + "\\.json")
                        )
                        .toList()) {
                        String name = file.getFileName().toString();
                        var node = json.readTree(Files.readString(file));
                        if (!(node instanceof ObjectNode object)) throw new IOException(
                            "Invalid legacy document: " + file
                        );
                        save(name.substring(0, name.length() - 5), object);
                    }
                }
                try (var statement = connection.createStatement()) {
                    statement.executeUpdate("INSERT INTO migrations VALUES (1)");
                }
                if (cloud != null) cloud.writeText(
                    "server_meta",
                    collection + "-legacy-import",
                    "{}"
                );
                connection.commit();
            } catch (IOException | SQLException | RuntimeException e) {
                connection.rollback();
                throw e;
            } finally {
                connection.setAutoCommit(true);
            }
        }

        synchronized ObjectNode read(String id) throws IOException {
            try (
                var query = connection.prepareStatement("SELECT payload FROM documents WHERE id=?")
            ) {
                query.setString(1, id);
                try (var rows = query.executeQuery()) {
                    return rows.next() ? (ObjectNode) json.readTree(rows.getString(1)) : null;
                }
            } catch (SQLException e) {
                throw new IOException(e);
            }
        }

        private RecipeIndex recipeIndex;

        synchronized RecipeIndex recipes() throws IOException {
            if (recipeIndex == null) {
                try {
                    recipeIndex = new RecipeIndex(connection, json);
                } catch (SQLException e) {
                    throw new IOException(e);
                }
            }
            return recipeIndex;
        }

        synchronized void save(String id, ObjectNode value) throws IOException {
            boolean own = false;
            try {
                own = connection.getAutoCommit();
                if (own) connection.setAutoCommit(false);
                var previous = recipeIndex != null && value.has("recipe") ? read(id) : null;
                String text = saveDocument(id, value);
                if (recipeIndex != null) recipeIndex.update(id, previous, value);
                // Firestore first: if it fails, the H2 change rolls back and the caller sees the error.
                if (cloud != null && deferred != null) deferred.put(id, text);
                else if (cloud != null) cloud.writeText(collection, id, text);
                if (own) connection.commit();
            } catch (SQLException | IOException | RuntimeException e) {
                try {
                    if (own) connection.rollback();
                } catch (SQLException rollback) {
                    e.addSuppressed(rollback);
                }
                if (e instanceof IOException io) throw io;
                throw new IOException(e);
            } finally {
                try {
                    if (own) connection.setAutoCommit(true);
                } catch (SQLException e) {
                    throw new IOException(e);
                }
            }
        }

        private String saveDocument(String id, ObjectNode value) throws IOException {
            try (
                var query = connection.prepareStatement(
                    "MERGE INTO documents (id, payload) KEY(id) VALUES (?, ?)"
                )
            ) {
                String text = json.writeValueAsString(value);
                query.setString(1, id);
                query.setString(2, text);
                query.executeUpdate();
                return text;
            } catch (SQLException e) {
                throw new IOException(e);
            }
        }

        interface Work {
            void run() throws IOException;
        }

        /**
         * Many saves in a row (seeding the catalog at start): Firestore gets them in batches at the
         * end instead of one request per save. Without Firestore it just runs the work.
         *
         * Only for work that is made again on every start (bundled recipes, nutrition): if the
         * upload fails the server still starts with the data in memory, and the next start, or
         * the next save of each document, sends it again.
         */
        synchronized void bulk(Work work) throws IOException {
            if (cloud == null || deferred != null) {
                work.run();
                return;
            }
            var batch = new LinkedHashMap<String, String>();
            deferred = batch;
            try {
                work.run();
            } finally {
                deferred = null;
            }
            if (batch.isEmpty()) return;
            try {
                cloud.writeTexts(collection, batch);
            } catch (IOException e) {
                org.slf4j.LoggerFactory.getLogger(DocumentDatabase.class).warn(
                    "Firestore upload of {} {} documents failed; they stay in memory and are sent again later: {}",
                    batch.size(),
                    collection,
                    e.getMessage()
                );
            }
        }

        synchronized void delete(String id) throws IOException {
            if (deferred != null) deferred.remove(id);
            if (cloud != null) cloud.delete(collection, id);
            try (var query = connection.prepareStatement("DELETE FROM documents WHERE id=?")) {
                query.setString(1, id);
                query.executeUpdate();
            } catch (SQLException e) {
                throw new IOException(e);
            }
        }

        synchronized List<String> ids(String before, int limit) throws IOException {
            try (
                var query = connection.prepareStatement(
                    "SELECT id FROM documents WHERE id < ? ORDER BY id DESC LIMIT ?"
                )
            ) {
                query.setString(1, before == null ? "~" : before);
                query.setInt(2, limit);
                try (var rows = query.executeQuery()) {
                    var result = new ArrayList<String>();
                    while (rows.next()) result.add(rows.getString(1));
                    return result;
                }
            } catch (SQLException e) {
                throw new IOException(e);
            }
        }
    }
}
