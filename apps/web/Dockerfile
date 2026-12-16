FROM node:22-alpine
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json next.config.ts postcss.config.mjs eslint.config.mjs drizzle.config.json ./
COPY apps ./apps
COPY src ./src
RUN npm run build
EXPOSE 3000
CMD ["npm", "run", "start"]
