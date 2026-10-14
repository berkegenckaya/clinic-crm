# Build context: repository root.  docker build -f apps/api/Dockerfile .
# One image serves the API and (from F3) the worker; Kamal picks the command.

FROM node:24-trixie-slim AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile --filter "@clinic/api..."
COPY tsconfig.base.json ./
COPY packages/db packages/db
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm --filter "@clinic/api..." run build \
 && pnpm --filter @clinic/api deploy --prod --legacy /out

FROM node:24-trixie-slim
ENV NODE_ENV=production
# The runtime needs only `node`. npm/npx/corepack bring their own dependency
# tree (and its CVEs) into production for nothing.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
COPY --from=build --chown=node:node /out .
# Amazon RDS CA bundle: production connects with sslmode=verify-full.
ADD --chmod=444 --checksum=sha256:56a0cae044b6cc433971d964347401692a92ea0294e392753a3ebdaee54d8b84 https://truststore.pki.rds.amazonaws.com/eu-central-1/eu-central-1-bundle.pem /app/rds-ca.pem
USER node
EXPOSE 4000
CMD ["node", "--import", "./dist/instrument.js", "dist/main.js"]
