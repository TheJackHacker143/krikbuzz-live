FROM node:24-bookworm-slim AS build
WORKDIR /work
COPY package*.json ./
RUN npm ci
COPY index.html ./
COPY src ./src
COPY public ./public
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/krikbuzz.sqlite
RUN mkdir /data && chown node:node /data
COPY --from=build /work/node_modules ./node_modules
COPY --from=build /work/dist ./dist
COPY package.json ./
COPY server ./server
COPY src/stats.js ./src/stats.js
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","server/node.mjs"]
