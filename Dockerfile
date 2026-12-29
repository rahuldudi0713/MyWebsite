# One container = website + API + admin panel
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app/backend
ENV NODE_ENV=production
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/ ./
COPY --from=build /app/dist /app/dist
ENV DATA_DIR=/data
VOLUME /data
EXPOSE 5000
CMD ["node", "server.js"]
