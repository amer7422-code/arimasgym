# The server and the staff console as one ready image, built on GitHub and run by Render without a build there.
# See docs/PUBLISH-FROM-GITHUB.md. Keep the Node version in step with render.yaml and .github/workflows/ci.yml.

FROM node:22.23.5-bookworm-slim AS base
# Prisma picks its engine by the OpenSSL it finds, so OpenSSL is here before anything is installed.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
# `npm ci` runs `prisma generate`, which reads the schema.
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm ci --prefix frontend
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY frontend ./frontend
# Writes admin-v2/. NODE_ENV only here: set earlier, it would leave the build tools out.
RUN NODE_ENV=production npm run build --prefix frontend
RUN npx tsc -p tsconfig.build.json

FROM base AS run
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npm cache clean --force
COPY scripts/migrate-deploy.cjs ./scripts/
COPY --from=build /app/dist ./dist
COPY --from=build /app/admin-v2 ./admin-v2
USER node
# The same two steps as `npm run start:prod`; exec, so the server itself gets Render's stop signal.
CMD ["sh", "-c", "node scripts/migrate-deploy.cjs && exec node dist/main"]
