FROM node:26.15.1-bookworm-slim AS build
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
COPY tooling ./tooling
COPY packages ./packages
COPY apps/web ./apps/web
RUN pnpm --filter @acme/web... install --frozen-lockfile \
 && pnpm --filter @acme/web... run build

FROM caddy:2-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /workspace/apps/web/dist /srv
USER nobody
EXPOSE 8080
