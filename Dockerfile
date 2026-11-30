# One container: the Expo web build is bundled into the Spring Boot jar and served
# from the same origin as the API, so the deployed site needs a single URL.

# 1) Expo web export -> dist/
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Firebase web config is baked into the web bundle at build time. Render passes service
# environment variables to the Docker build as build arguments. Empty = accounts turned off.
ARG EXPO_PUBLIC_FIREBASE_API_KEY=""
ARG EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=""
ARG EXPO_PUBLIC_FIREBASE_PROJECT_ID=""
ARG EXPO_PUBLIC_FIREBASE_APP_ID=""
RUN npx expo export --platform web

# 2) Spring Boot jar with dist/ copied into static/
FROM eclipse-temurin:21-jdk AS api
WORKDIR /app
COPY gradlew settings.gradle build.gradle ./
COPY gradle gradle
RUN chmod +x gradlew && ./gradlew --no-daemon --quiet help
COPY src src
COPY --from=web /app/dist dist
RUN ./gradlew --no-daemon bootJar \
  && cp "$(ls build/libs/*.jar | grep -v plain | head -n 1)" app.jar

# 3) Runtime
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=api /app/app.jar app.jar
# Ready-made AI photos for the 24 starter recipes. Copied into the volume on start (never
# overwriting), so a fresh or wiped /data does not pay to generate them again.
COPY seed/recipe-photos seed/recipe-photos
# Everything the server writes lives under /data: mount a persistent volume there,
# or community posts, photos and survey answers vanish on every redeploy.
ENV HOST=0.0.0.0 \
    PORT=8080 \
    COMMUNITY_STORAGE=/data/community \
    MODERATION_STORAGE=/data/moderation \
    RECIPE_PHOTO_STORAGE=/data/recipe-photos \
    RECIPE_STATS_STORAGE=/data/recipe-stats \
    TTS_CACHE=/data/tts-cache \
    TTS_ENABLED=false
EXPOSE 8080
CMD ["sh", "-c", "mkdir -p \"$RECIPE_PHOTO_STORAGE\" && for f in seed/recipe-photos/*; do [ -e \"$RECIPE_PHOTO_STORAGE/${f##*/}\" ] || cp \"$f\" \"$RECIPE_PHOTO_STORAGE/\"; done && exec java -XX:MaxRAMPercentage=75 -jar app.jar"]
