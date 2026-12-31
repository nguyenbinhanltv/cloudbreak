# The game is static files, and models and textures are committed, so neither Blender nor a browser is needed here.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json THIRD-PARTY-LICENSES.txt ./
COPY tools/ktx2.json tools/
COPY public public
COPY src src
RUN npx vite build
COPY deploy/site.mjs deploy/
RUN node deploy/site.mjs dist site.conf

# Runs as uid 101 and writes only to /tmp, so the root filesystem can be read-only.
FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY deploy/nginx.conf /etc/nginx/nginx.conf
# One layer for each kind: a release that changes only code is a download of a few MB for the cluster, not of 350.
COPY --from=build /app/dist/textures /srv/www/textures
COPY --from=build /app/dist/ktx2 /srv/www/ktx2
COPY --from=build /app/dist/models /srv/www/models
COPY --from=build /app/dist/environments /srv/www/environments
COPY --from=build /app/dist/assets /srv/www/assets
COPY --from=build /app/dist/index.html /app/dist/index.html.gz /app/dist/icon.svg /app/dist/icon.svg.gz /app/dist/share.jpg /srv/www/
# Next to the site, not in it: nobody can ask for it.
COPY --from=build /app/site.conf /srv/
EXPOSE 8080
