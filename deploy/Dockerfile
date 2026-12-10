# Builds the Laravel Go app in app/ into one small image. Caddy in front only terminates TLS.

FROM node:24-alpine AS assets
WORKDIR /src
COPY app/package.json app/package-lock.json app/
RUN npm ci --prefix app
COPY dist/ dist/
COPY deploy/export.cjs deploy/export.cjs
COPY app/ app/
# The curriculum embedded in the binary must match the standalone edition in dist/.
RUN node deploy/export.cjs /tmp/seed.json && cmp /tmp/seed.json app/curriculum/seed.json \
    || (echo "app/curriculum/seed.json is out of date: run node deploy/export.cjs app/curriculum/seed.json" && exit 1)
RUN cd app && npx vp test run && npm run types:check && npm run build

FROM golang:1.27-alpine AS compiler
WORKDIR /src/app
COPY app/go.mod app/go.sum ./
RUN go mod download
COPY app/ ./
# Feature tests need PostgreSQL, so they run in development and CI; the database-free packages run here.
RUN go vet ./... && go test ./course/... ./accounts/... ./mongoimport/... \
    && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/app .

FROM gcr.io/distroless/static-debian12:nonroot AS app
WORKDIR /app
COPY --from=compiler /out/app /app/app
COPY --from=assets /src/app/public /app/public
COPY --chown=65532:65532 app/storage /app/storage
ENV APP_ENV=production \
    APP_DEBUG=false \
    SERVER_HOST=0.0.0.0 \
    SERVER_PORT=8000 \
    LOG_CHANNEL=stderr
EXPOSE 8000
ENTRYPOINT ["/app/app"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
