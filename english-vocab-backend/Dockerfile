# Production image of the backend. Built by GitHub Actions (see .github/workflows/backend.yml), so
# the small server only pulls it. On start it runs the database migrations, loads the word list into
# an empty database, then starts the API (see docker-entrypoint.sh).

# --- build: all dependencies, compile TypeScript ------------------------------------------------
FROM node:22-bookworm-slim AS build
WORKDIR /app
# The scraper's Chromium isn't needed to build or run the API.
ENV PUPPETEER_SKIP_DOWNLOAD=true
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npx nest build

# --- runtime: production dependencies, compiled code, the word seed ------------------------------
FROM node:22-bookworm-slim
WORKDIR /app
# The git commit, set by CI; shown as the version label of the ev_app_info metric.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
ENV NODE_ENV=production \
    PUPPETEER_SKIP_DOWNLOAD=true \
    PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# words.json.gz is found next to package.json (see src/seeds/word-seed.ts).
COPY seeds ./seeds
COPY docker-entrypoint.sh docker-healthcheck.js ./
RUN chmod +x docker-entrypoint.sh

USER node
# 3000: the API (published through the tunnel). 9464: Prometheus metrics, internal only.
EXPOSE 3000 9464
# Generous start period: migrations and the first word seed run before the API starts.
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 CMD ["node", "docker-healthcheck.js"]
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/src/main.js"]
