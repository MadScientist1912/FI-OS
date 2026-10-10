# syntax=docker/dockerfile:1
# Build from the repository root. Replace the base tag with a reviewed digest
# in the release record before the hosted pilot is approved.
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY apps ./apps
COPY packages ./packages
COPY deploy ./deploy
COPY tsconfig.json ./
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_MICROSOFT_TENANT
ENV NEXT_TELEMETRY_DISABLED=1
# These are public Firebase/OAuth identifiers. Never pass private keys or
# Microsoft client secrets as Docker arguments; use the cloud secret store.
RUN npm run build && node deploy/write-build-config.mjs

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=8080 \
    FIO_AUTH_MODE=firebase \
    FIO_ALLOW_DEMO_AUTH=false \
    FIO_STORAGE_MODE=firebase \
    FIO_ALLOW_LOCAL_STORAGE=false \
    FIO_FIREBASE_MANAGED_JOURNEY_READY=false
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/fios-build-config.json ./fios-build-config.json
COPY --from=build --chown=node:node /app/deploy ./deploy
USER node
EXPOSE 8080
CMD ["node", "deploy/start-production.mjs"]
