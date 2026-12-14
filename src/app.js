import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import authRoutes from './routes/auth.routes.js';
import listingsRoutes from './routes/listings.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import socialRoutes from './routes/social.routes.js';
import adminRoutes from './routes/admin.routes.js';
import rolesRoutes from './routes/roles.routes.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));
app.use(
  '/api/',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
  })
);

app.get('/', (_req, res) => {
  res.json({
    service: 'BakiMalBikri Backend API',
    status: 'ok',
    version: '1.0.0',
  });
});

app.get('/api/v1/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.use('/api/v1', authRoutes);
app.use('/api/v1', listingsRoutes);
app.use('/api/v1', ordersRoutes);
app.use('/api/v1', socialRoutes);
app.use('/api/v1', adminRoutes);
app.use('/api/v1', rolesRoutes);

app.use((err, _req, res, _next) => {
  console.error('Unhandled API Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

export default app;
