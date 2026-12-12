process.env.TZ = process.env.TZ || 'Asia/Kolkata';

import './db-mysql.js';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import { createApp, attachErrorHandler } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = createApp();

const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

attachErrorHandler(app);

const PORT = Number(process.env.PORT) || 12000;
app.listen(PORT, '0.0.0.0', async () => {
  const row = await db.get('SELECT COUNT(*) AS c FROM employees');
  console.log(`Karya HRMS API listening on http://0.0.0.0:${PORT} (${row.c} employees, MySQL)`);
});
