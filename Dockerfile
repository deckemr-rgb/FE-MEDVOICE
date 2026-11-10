# Frontend MedVoice: build Vue (Node) lalu dilayani nginx yang mem-proxy /v1 (HTTP + WebSocket) ke engine API.
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM nginx:1.27-alpine
# nginx mengisi ${API_UPSTREAM} dan ${FRAME_ANCESTORS} dari env saat start (fitur templates bawaan image nginx).
ENV API_UPSTREAM=http://api:8000 FRAME_ANCESTORS=""
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/dist /usr/share/nginx/html/ui
EXPOSE 80
