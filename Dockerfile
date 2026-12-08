FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/noel.sqlite

VOLUME ["/app/data"]
EXPOSE 3000

CMD ["node", "--no-warnings=ExperimentalWarning", "server/index.js"]
