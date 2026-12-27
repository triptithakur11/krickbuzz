FROM node:22-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY shared ../shared
COPY client ./
RUN npm run build

FROM node:22-alpine
RUN apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
COPY server/prisma ./prisma
RUN npm ci --omit=dev
COPY shared ../shared
COPY server ./
COPY --from=client /app/client/dist ../client/dist
USER node
EXPOSE 5000
CMD ["node", "index.js"]
