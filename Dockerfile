FROM node:24-slim

# Prisma's schema engine needs openssl
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# If installing better-sqlite3 fails with a compile error, also add: python3 make g++

RUN corepack enable
WORKDIR /app
COPY . .

RUN pnpm install --frozen-lockfile
# The Prisma client and the Zod schemas are generated, not committed
RUN DATABASE_URL=file:/tmp/build.db pnpm --filter @durance/db exec prisma generate
RUN pnpm --filter @durance/client build

ENV NODE_ENV=production \
  DATABASE_URL=file:/data/quiz.db \
  MEDIA_DIR=/data/media
RUN mkdir -p /data
VOLUME /data
EXPOSE 11111

HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:11111/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Apply any new migrations, then start. exec lets Node receive the stop signal.
WORKDIR /app/apps/server
CMD ["sh", "-c", "pnpm --filter @durance/db exec prisma migrate deploy && exec ./node_modules/.bin/tsx src/index.ts"]