FROM node:22-alpine AS builder

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/fuse/package.json packages/fuse/package.json
COPY apps/console/package.json apps/console/package.json

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm --filter fuse-agent build && pnpm --filter @fuse/console build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

COPY --from=builder /app ./

EXPOSE 3000
CMD ["pnpm", "--filter", "@fuse/console", "exec", "next", "start", "-p", "3000", "-H", "0.0.0.0"]
