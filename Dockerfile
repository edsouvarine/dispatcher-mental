FROM node:20-alpine

WORKDIR /app

# Installation des dépendances système pour better-sqlite3
RUN apk add --no-cache python3 make g++

COPY package*.json ./
COPY tsconfig.json ./
RUN npm ci

COPY src/ ./src/
RUN npm run build || true

# Création du répertoire de données
RUN mkdir -p /app/data

EXPOSE 3100

CMD ["npm", "start"]
