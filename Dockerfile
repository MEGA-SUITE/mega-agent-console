FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine AS final
COPY --from=build /app/dist /usr/share/nginx/html
COPY --from=build /app/public/_redirects /usr/share/nginx/html/_redirects
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
