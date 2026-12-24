FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json tsconfig.base.json vite.config.ts rooms.mjs rooms.d.mts pens.mjs pens.d.mts accounts.mjs accounts.d.mts ./
COPY src ./src
COPY packages ./packages
COPY public ./public
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production MORI_HOST=0.0.0.0 MORI_PORT=7281 MORI_DATA_DIR=/data/rooms MORI_ROOMS=off
RUN mkdir -p /data/rooms && chown -R node:node /data
COPY --from=build /app/dist ./dist
COPY serve.mjs rooms.mjs pens.mjs accounts.mjs LICENSE LICENSE-* THIRD-PARTY-NOTICES.txt ./
COPY docs/online-library-license.txt ./docs/
USER node
EXPOSE 7281
HEALTHCHECK --interval=30s --start-period=10s --timeout=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.MORI_PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","serve.mjs"]
