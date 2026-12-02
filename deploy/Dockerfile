FROM node:24-alpine AS assets
WORKDIR /src
COPY deploy/web/package*.json deploy/web/
RUN npm ci --prefix deploy/web
COPY dist/ dist/
COPY deploy/export.cjs deploy/export.cjs
COPY deploy/web/ deploy/web/
RUN node deploy/export.cjs /curriculum.json && npm test --prefix deploy/web && npm run build --prefix deploy/web

FROM golang:1.27-alpine AS compiler
WORKDIR /src
COPY deploy/api/go.mod deploy/api/go.sum ./
RUN go mod download
COPY deploy/api/ ./
RUN go test ./... && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /api .

FROM alpine:3.23 AS api
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=compiler /api /app/api
COPY --from=assets /curriculum.json /app/curriculum.json
USER 65532:65532
ENTRYPOINT ["/app/api"]

FROM caddy:2-alpine AS web
COPY --from=assets /src/deploy/web/dist /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
