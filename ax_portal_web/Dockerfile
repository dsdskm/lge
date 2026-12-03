FROM node:22-bookworm-slim AS build

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

RUN corepack enable && corepack prepare pnpm@11.0.6 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile

ARG API_INTERNAL_URL=http://127.0.0.1:4310
ENV API_INTERNAL_URL=${API_INTERNAL_URL}

RUN pnpm --filter @workflow/api build \
  && pnpm --filter @workflow/web build

FROM build AS api
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV API_PORT=4310
RUN npm install --global @anthropic-ai/claude-code@2.1.334
EXPOSE 4310
CMD ["node", "apps/api/dist/apps/api/src/main.js"]

FROM build AS web
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
EXPOSE 3000
CMD ["pnpm", "--filter", "@workflow/web", "exec", "next", "start", "--hostname", "0.0.0.0", "--port", "3000"]

FROM build AS planning-agent
ENV HOST=0.0.0.0
ENV PLANNING_AGENT_PORT=4324
EXPOSE 4324
CMD ["node", "apps/planning-agent/src/server.mjs"]

FROM build AS design-agent
ENV HOST=0.0.0.0
ENV DESIGN_AGENT_PORT=4321
EXPOSE 4321
CMD ["node", "apps/design-agent/src/server.mjs"]

FROM build AS simulation-agent
ENV HOST=0.0.0.0
ENV SIMULATION_AGENT_PORT=4323
EXPOSE 4323
CMD ["node", "apps/simulation-agent/src/server.mjs"]

FROM build AS implementation-agent
ENV HOST=0.0.0.0
ENV IMPLEMENTATION_AGENT_PORT=4325
EXPOSE 4325
CMD ["node", "apps/implementation-agent/src/server.mjs"]

FROM build AS validation-agent
ENV HOST=0.0.0.0
ENV VALIDATION_AGENT_PORT=4322
EXPOSE 4322
CMD ["node", "apps/validation-agent/src/server.mjs"]
