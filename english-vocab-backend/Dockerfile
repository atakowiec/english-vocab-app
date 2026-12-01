# Production image of the backend. Built by GitHub Actions (see .github/workflows/backend.yml), so
# the small server only pulls it. Runs the database migrations on start, then the API.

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
ENV NODE_ENV=production \
    PUPPETEER_SKIP_DOWNLOAD=true \
    PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# words.json.gz is found next to package.json (see src/seeds/word-seed.ts).
COPY seeds ./seeds
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

USER node
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/src/main.js"]
