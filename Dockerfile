# Stage 1: Build Next.js frontend on Debian (glibc-compatible with python:3.12-slim)
FROM node:22-bookworm-slim AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Unified runtime (FastAPI + Next.js on a single port for Render / PaaS)
FROM python:3.12-slim

WORKDIR /app

# Copy Node.js binary from glibc builder stage
COPY --from=frontend-builder /usr/local/bin/node /usr/local/bin/node

# Install uv and backend dependencies
RUN pip install --no-cache-dir uv
COPY backend/pyproject.toml backend/uv.lock* /app/backend/
RUN cd /app/backend && uv sync --no-dev --python 3.12

# Copy backend application & migrations
COPY backend/alembic.ini /app/backend/
COPY backend/alembic /app/backend/alembic
COPY backend/app /app/backend/app

# Copy built Next.js application
COPY --from=frontend-builder /app/frontend/package.json /app/frontend/package.json
COPY --from=frontend-builder /app/frontend/node_modules /app/frontend/node_modules
COPY --from=frontend-builder /app/frontend/.next /app/frontend/.next
COPY --from=frontend-builder /app/frontend/next.config.ts /app/frontend/next.config.ts

COPY start.sh /app/start.sh
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

ENV NODE_ENV=production
ENV BACKEND_INTERNAL_URL=http://127.0.0.1:8000

EXPOSE 3000
CMD ["/app/start.sh"]
