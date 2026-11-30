# Sunwai: plain Node, no packages to install, no keys needed.
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
# Conversations are saved here, so they survive a restart.
RUN mkdir -p /app/data && chown node:node /app/data
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "server.js"]
