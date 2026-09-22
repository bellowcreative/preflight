# PreFlight backend. Needs Playwright's Chromium + its OS-level dependencies
# (font libraries, GTK, etc) — Docker is the reliable way to get those right
# in production rather than fighting a host platform's package manager.
FROM node:20-bookworm-slim

WORKDIR /app

# Install dependencies for both the backend and the Sidecar lib it imports
# (they're separate package.json files — Sidecar is the same code the
# macOS app's sidecar uses, shared rather than duplicated).
COPY backend/package.json backend/package-lock.json* ./backend/
COPY Sidecar/package.json Sidecar/package-lock.json ./Sidecar/

RUN cd backend && npm install --omit=dev
RUN cd Sidecar && npm install --omit=dev

# Only Chromium — Firefox/WebKit aren't used by anything this backend runs
# (Cross Browser Check is a pure-frontend iframe preview now).
RUN npx --prefix backend playwright install --with-deps chromium

COPY Sidecar ./Sidecar
COPY backend ./backend

ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "backend/server.js"]
