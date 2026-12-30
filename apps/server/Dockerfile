# Build context: repository root.
#   docker compose -f apps/server/compose.yaml up -d --build
FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@12.18.0
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --prod --filter @mizan/server...

# The web app (Expo web export), served by the server itself.
FROM deps AS web
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter @mizan/mobile...
COPY packages/core packages/core
COPY apps/mobile apps/mobile
RUN cd apps/mobile && CI=1 pnpm build:web

FROM node:26-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5
ENV NODE_ENV=production MIZAN_HOST=0.0.0.0 MIZAN_DATA_DIR=/data MIZAN_FOODS_DB=/foods/foods.sqlite MIZAN_RELEASES_DIR=/releases MIZAN_WEB_DIR=/web MIZAN_WATCH=on MIZAN_LOOKUP=on MIZAN_PUSH=on MIZAN_SPEECH_DIR=/speech
# Reads the ingredient list on a photo, on this machine (src/ocr.ts).
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=deps /app ./
COPY packages/core/src packages/core/src
COPY apps/server/src apps/server/src
COPY --from=web /app/apps/mobile/dist-web /web
WORKDIR /app/apps/server
USER 10001:10001
EXPOSE 8795
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8795/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "src/main.ts"]
