FROM node:26.15.1-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
RUN npm ci -w frontend --ignore-scripts
COPY apps/frontend apps/frontend
RUN npm run build -w frontend

FROM node:26.15.1-slim
ENV NODE_ENV=production NITRO_HOST=0.0.0.0 NITRO_PORT=3001
WORKDIR /app
COPY --from=build /app/apps/frontend/.output ./.output
USER node
EXPOSE 3001
CMD ["node", ".output/server/index.mjs"]
