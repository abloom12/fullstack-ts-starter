FROM node:26.15.1-bookworm-slim AS build
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
COPY tooling ./tooling
COPY packages ./packages
COPY apps/server ./apps/server
RUN pnpm --filter @acme/server... install --frozen-lockfile \
 && pnpm --filter @acme/server... run build

# Bundling drops unused optional peers (including Expo and test tooling).
# CommonJS dependencies need require for Node built-ins in the ESM bundle.
RUN pnpm --filter @acme/server exec esbuild dist/index.js \
    --bundle --platform=node --target=node26 --format=esm \
    --define:process.env.NODE_ENV='"production"' \
    --banner:js='import {createRequire} from "node:module"; const require=createRequire(import.meta.url);' \
    --outfile=/server.mjs

FROM node:26.15.1-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /server.mjs .
USER node
EXPOSE 3000
CMD ["node", "server.mjs"]
