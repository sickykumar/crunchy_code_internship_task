# Stage 1: prepare static assets
FROM node:24-alpine AS builder
WORKDIR /app
COPY index.html ./

# Stage 2: tiny Nginx runtime (size budget: < 80 MB)
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/index.html /usr/share/nginx/html/index.html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:80/ || exit 1
