# Malam Workflow Modeler (Angular 17) - multi-stage build.
# Stage 1 builds the production bundle with npm; stage 2 serves it with nginx.
# The base-href matches the edge-proxy location /modeler/, so no port of its own.

FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build -- --base-href /modeler/

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ethiopiaone-workflow-modeler/browser /usr/share/nginx/html
EXPOSE 80
