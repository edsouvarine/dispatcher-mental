const fs = require('fs');
const buf = fs.readFileSync('/home/node/.n8n/database.sqlite');
const str = buf.toString('utf8');
const matches = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
console.log(matches ? [...new Set(matches)].slice(0,10) : 'No email found');
