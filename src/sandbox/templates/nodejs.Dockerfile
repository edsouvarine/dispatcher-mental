FROM node:20-slim
WORKDIR /sandbox

# Installation des dépendances Node.js
RUN npm install --global airtable

# Le script sera copié au runtime
COPY script.js .
CMD ["node", "script.js"]
