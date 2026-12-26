FROM node:26.15.1-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci -w backend
COPY apps/backend/tsconfig.json apps/backend/
COPY apps/backend/src apps/backend/src
RUN npm run build -w backend


FROM node:26.15.1-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci -w backend --omit=dev
COPY --from=build /app/apps/backend/dist apps/backend/dist
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
WORKDIR /app/apps/backend
EXPOSE 3000
CMD ["node", "dist/index.js"]
