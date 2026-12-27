# The app:        docker build --target app -t shop-app .
# The night jobs: docker build --target tools -t shop-tools .   (migrate, books, backup)
FROM node:22-slim AS source
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

FROM source AS build
RUN BUILD_STANDALONE=1 npm run build

FROM source AS tools
# The PostgreSQL client must be as new as the server. Supabase runs 17
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg python3 \
 && install -d /etc/apt/keyrings \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /etc/apt/keyrings/pgdg.gpg \
 && curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | gpg --dearmor -o /etc/apt/keyrings/gcloud.gpg \
 && . /etc/os-release \
 && echo "deb [signed-by=/etc/apt/keyrings/pgdg.gpg] https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && echo "deb [signed-by=/etc/apt/keyrings/gcloud.gpg] https://packages.cloud.google.com/apt cloud-sdk main" > /etc/apt/sources.list.d/gcloud.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 google-cloud-cli \
 && rm -rf /var/lib/apt/lists/*
CMD ["bash", "ops/backup.sh"]

FROM node:22-slim AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=8080
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 8080
CMD ["node", "server.js"]
