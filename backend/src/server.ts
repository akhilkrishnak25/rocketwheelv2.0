import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { initSocketIO } from './services/socket.service';
import { startBackgroundSchedulers } from './services/scheduler.service';
import { errorHandler } from './middleware/auth.middleware';

import authRoutes from './modules/auth/auth.routes';
import categoriesRoutes from './modules/categories/categories.routes';
import vendorsRoutes from './modules/vendors/vendors.routes';
import productsRoutes from './modules/products/products.routes';
import customerRoutes from './modules/customer/customer.routes';
import ordersRoutes from './modules/orders/orders.routes';
import deliveryRoutes from './modules/delivery/delivery.routes';
import adminRoutes from './modules/admin/admin.routes';
import vendorHubRoutes from './modules/vendor-hub/vendor-hub.routes';

const app = express();
const server = http.createServer(app);

// Trust Render / reverse-proxy headers so rate limiting and req.ip work properly
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin: env.CORS_ORIGINS,
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Static assets: official RocketWheel logo & uploads
app.use('/brand', express.static(path.resolve(process.cwd(), 'public', 'brand')));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    service: 'RocketWheel API',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

// OpenAPI Documentation
const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'RocketWheel Hyperlocal Delivery Platform API',
    version: '1.0.0',
    description: 'Centralized REST + Socket.IO API for Customer, Vendor, Delivery Partner, and Admin apps.',
  },
  servers: [{ url: env.PUBLIC_API_URL }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/api/health': { get: { summary: 'Health check', responses: { '200': { description: 'OK' } } } },
    '/api/auth/login': { post: { summary: 'Login with email or phone + password', responses: { '200': { description: 'Tokens' } } } },
    '/api/auth/register': { post: { summary: 'Register customer/vendor/delivery account', responses: { '201': { description: 'Created' } } } },
    '/api/auth/otp/request': { post: { summary: 'Request rate-limited OTP', responses: { '200': { description: 'Sent' } } } },
    '/api/auth/otp/verify': { post: { summary: 'Verify OTP and sign in', responses: { '200': { description: 'Tokens' } } } },
    '/api/categories': { get: { summary: 'List active categories', responses: { '200': { description: 'Array' } } } },
    '/api/vendors/nearby': { get: { summary: 'Discover nearby approved shops by GPS lat/lng', responses: { '200': { description: 'Shops' } } } },
    '/api/products/catalog': { get: { summary: 'Search and filter products', responses: { '200': { description: 'Products' } } } },
    '/api/products/bulk-import/template': { get: { summary: 'Download Excel bulk import template', responses: { '200': { description: 'XLSX' } } } },
    '/api/products/bulk-import/preview': { post: { summary: 'Preview and validate Excel/CSV upload', responses: { '200': { description: 'Preview' } } } },
    '/api/products/bulk-import/execute': { post: { summary: 'Execute idempotent background bulk import', responses: { '202': { description: 'Job' } } } },
    '/api/customer/home': { get: { summary: 'Customer home screen feed', responses: { '200': { description: 'Home feed' } } } },
    '/api/customer/cart': { get: { summary: 'Multi-shop cart grouped by vendor', responses: { '200': { description: 'Cart' } } } },
    '/api/orders/checkout': { post: { summary: 'Multi-shop transactional checkout', responses: { '201': { description: 'Order created' } } } },
    '/api/orders/vendor-orders/{id}/respond': { post: { summary: 'Vendor accept or reject incoming order', responses: { '200': { description: 'Updated' } } } },
    '/api/orders/vendor-orders/{id}/modifications': { post: { summary: 'Vendor propose item modifications for customer approval', responses: { '201': { description: 'Created' } } } },
    '/api/orders/modifications/{modId}/respond': { post: { summary: 'Customer approve/reject proposed modifications', responses: { '200': { description: 'Updated' } } } },
    '/api/delivery/assign': { post: { summary: 'Auto or manual delivery partner assignment', responses: { '200': { description: 'Assignment' } } } },
    '/api/admin/dashboard': { get: { summary: 'Admin KPIs and analytics charts', responses: { '200': { description: 'Stats' } } } },
  },
};
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

// Mount API Modules
app.use('/api/auth', authRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/vendors', vendorsRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/vendor-hub', vendorHubRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

app.use(errorHandler);

initSocketIO(server);
startBackgroundSchedulers();

server.listen(env.PORT, '0.0.0.0', () => {
  console.log(`🚀 RocketWheel API running on http://0.0.0.0:${env.PORT}`);
  console.log(`📚 OpenAPI Docs: http://0.0.0.0:${env.PORT}/api/docs`);
});
