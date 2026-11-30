# syntax=docker/dockerfile:1
# Lửa Hồng — C++ backend (Drogon) serving the statically exported Next.js frontend.
# Stages: web (Node, builds out/) · deps (Drogon from source) · build (server + ctest) · runtime (slim).

ARG DEBIAN=bookworm
ARG DROGON_VERSION=v1.9.14

FROM node:22-bookworm-slim AS web
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && test -f out/index.html

FROM debian:${DEBIAN} AS deps
ARG DROGON_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential cmake git ca-certificates pkg-config \
      libjsoncpp-dev uuid-dev zlib1g-dev libssl-dev libbrotli-dev libpq-dev libsqlite3-dev \
    && rm -rf /var/lib/apt/lists/*
# Drogon + trantor built static, PostgreSQL and SQLite3 clients enabled, no ORM generator/examples/tests.
RUN git clone --depth 1 --branch ${DROGON_VERSION} --recurse-submodules --shallow-submodules https://github.com/drogonframework/drogon /src/drogon \
    && cmake -S /src/drogon -B /src/drogon/build -DCMAKE_BUILD_TYPE=Release \
         -DBUILD_SHARED_LIBS=OFF -DBUILD_EXAMPLES=OFF -DBUILD_CTL=OFF -DBUILD_TESTING=OFF \
         -DBUILD_POSTGRESQL=ON -DBUILD_SQLITE=ON -DBUILD_MYSQL=OFF -DBUILD_REDIS=OFF -DBUILD_YAML_CONFIG=OFF \
    && cmake --build /src/drogon/build -j"$(nproc)" \
    && cmake --install /src/drogon/build \
    && rm -rf /src/drogon

FROM deps AS build
WORKDIR /src
COPY server/ ./server/
# CMake embeds db/schema.pg.sql and db/schema.sqlite.sql into the binary.
COPY db/ ./db/
RUN cmake -S server -B server/build -DCMAKE_BUILD_TYPE=Release \
    && cmake --build server/build -j"$(nproc)" \
    && (cd server/build && ctest --output-on-failure)

FROM debian:${DEBIAN}-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
      libjsoncpp25 libuuid1 zlib1g libssl3 libbrotli1 libpq5 libsqlite3-0 ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 10001 -m -d /app hotpot
WORKDIR /app
COPY --from=build /src/server/build/hotpot-server /src/server/build/hotpot-cli /usr/local/bin/
COPY --from=web /web/out ./out
COPY db ./db
# /data holds uploads and the SQLite file (used only when DATABASE_URL is not set).
RUN mkdir -p /data/uploads && chown -R hotpot:hotpot /data /app
ENV PORT=3000 HOST=0.0.0.0 STATIC_DIR=/app/out UPLOAD_DIR=/data/uploads DB_PATH=/data/hotpot.db HOTPOT_IN_DOCKER=1
USER hotpot
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 CMD curl -fsS "http://127.0.0.1:${PORT}/api/menu" >/dev/null || exit 1
CMD ["hotpot-server"]
