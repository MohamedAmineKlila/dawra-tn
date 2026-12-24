/**
 * DAWRA TN - Fastify API server.
 *
 *   node src/server.js            (default port 4000)
 *   PORT=5000 node src/server.js
 */
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

import { getDb } from './db/index.js';
import authPlugin from './plugins/auth.js';
import { HttpError } from './services/validate.js';

import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import orderRoutes from './routes/orders.js';
import dashboardRoutes from './routes/dashboard.js';
import predictionRoutes from './routes/predictions.js';
import optimizerRoutes from './routes/optimizer.js';
import scheduleRoutes from './routes/schedule.js';
import trackingRoutes from './routes/tracking.js';
import historyRoutes from './routes/history.js';
import analyticsRoutes from './routes/analytics.js';
import adminRoutes from './routes/admin.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4000;
const HOST = process.env.HOST || '127.0.0.1';

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || 'info',
    transport: process.env.NODE_ENV === 'production' ? undefined : undefined,
  },
  bodyLimit: 12 * 1024 * 1024, // CSV uploads
});

// ---------------------------------------------------------------- plugins
await app.register(cors, {
  origin: (origin, cb) => {
    const allowed = (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173')
      .split(',')
      .map((s) => s.trim());
    if (!origin || allowed.includes(origin)) cb(null, true);
    else cb(null, false);
  },
  credentials: false,
});
await app.register(authPlugin);

// ------------------------------------------------------------- error handler
app.setErrorHandler((error, request, reply) => {
  if (error instanceof HttpError) {
    reply.code(error.statusCode).send({ error: error.message, details: error.details || null });
    return;
  }
  if (error.validation) {
    reply.code(400).send({ error: 'Validation failed', details: error.validation });
    return;
  }
  if (error.statusCode && error.statusCode < 500) {
    reply.code(error.statusCode).send({ error: error.message });
    return;
  }
  request.log.error(error);
  reply.code(500).send({ error: 'Internal server error', message: process.env.NODE_ENV === 'development' ? error.message : undefined });
});

// ---------------------------------------------------------------- routes
await app.register(authRoutes);
await app.register(catalogRoutes);
await app.register(orderRoutes);
await app.register(predictionRoutes);
await app.register(optimizerRoutes);
await app.register(scheduleRoutes);
await app.register(trackingRoutes);
await app.register(historyRoutes);
await app.register(analyticsRoutes);
await app.register(adminRoutes);
await app.register(dashboardRoutes);

// ------------------------------------------------------ static frontend
const distDir = process.env.FRONTEND_DIST || join(__dirname, '..', '..', 'frontend', 'dist');
const hasDist = existsSync(distDir);
if (hasDist) {
  // wildcard: true → files are resolved on every request (content-hashed assets
  // keep working after a frontend rebuild without restarting the API).
  await app.register(fastifyStatic, { root: distDir, prefix: '/', wildcard: true });
}

// Single not-found handler: JSON for API paths, the SPA shell otherwise.
app.setNotFoundHandler((request, reply) => {
  if (request.url.startsWith('/api/')) {
    reply.code(404).send({ error: `Route ${request.method} ${request.url} not found` });
    return;
  }
  if (hasDist) {
    reply.sendFile('index.html');
    return;
  }
  reply.code(404).send({ error: `Route ${request.method} ${request.url} not found` });
});

// ---------------------------------------------------------------- start
async function start() {
  try {
    getDb(); // opens the database + applies the schema
    await app.listen({ port: PORT, host: HOST });
    console.log('──────────────────────────────────────────────────────────');
    console.log('  DAWRA TN API  ·  دَوْرة تونس');
    console.log(`  http://${HOST}:${PORT}`);
    console.log(`  health : http://${HOST}:${PORT}/api/health`);
    console.log(`  config : http://${HOST}:${PORT}/api/config`);
    console.log('──────────────────────────────────────────────────────────');
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();

export default app;
