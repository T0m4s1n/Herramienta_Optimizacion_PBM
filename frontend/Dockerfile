# Frontend Next.js (Wordy) — imagen de producción para AWS ECS Fargate.
# Usa `output: "standalone"` (activado con NEXT_OUTPUT_STANDALONE=1 en next.config.ts).
#
# Las variables NEXT_PUBLIC_* se incrustan en el bundle al compilar, por eso
# llegan como build args (el pipeline las toma de las variables del environment
# "production" de GitHub).

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY patches ./patches
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
ARG NEXT_PUBLIC_PBM_API_BASE
ARG NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID=""
ARG NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID=""
ARG NEXT_PUBLIC_OAUTH_REDIRECT_URI=""
ENV NEXT_PUBLIC_PBM_API_BASE=$NEXT_PUBLIC_PBM_API_BASE \
    NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID \
    NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID=$NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID \
    NEXT_PUBLIC_OAUTH_REDIRECT_URI=$NEXT_PUBLIC_OAUTH_REDIRECT_URI \
    NEXT_OUTPUT_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
