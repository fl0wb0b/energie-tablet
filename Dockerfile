# energie-tablet: Anzeige fürs Wand-Tablet. Gebaut ohne Netz (docker build --network none):
# kein apt, kein npm, nur die schon vorhandene Basis. Den Init-Prozess liefert compose.yaml (init: true).
# Aufruf: git archive <Commit> | docker build --network none --build-arg COMMIT=<Commit> -t energie-tablet:<Tag> -
FROM node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee

ARG COMMIT=unbekannt

# Eigener Benutzer ohne Anmeldung; der Dienst liest keine geheimen Dateien und braucht kein root.
RUN groupadd --gid 10001 app \
 && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin app \
 && mkdir /data /config \
 && chown 10001:10001 /data

WORKDIR /app
COPY package.json ./package.json
COPY src ./src
COPY seite ./seite

ENV NODE_ENV=production
LABEL energie-tablet.commit="${COMMIT}"

USER 10001:10001
VOLUME /data
EXPOSE 8091

HEALTHCHECK --interval=60s --timeout=10s --start-period=30s --retries=3 CMD ["node", "/app/src/gesund.js"]
CMD ["node", "/app/src/main.js"]
