// src/setupProxy.js
// Proxies both /api and /assets to the FastAPI backend (port 8000) during development.
// Place this file at: src/setupProxy.js
// Requires: http-proxy-middleware (already included with Create React App)

const { createProxyMiddleware } = require('http-proxy-middleware');

const BACKEND = process.env.REACT_APP_API_URL || 'http://localhost:8000';

module.exports = function (app) {
  app.use(
    ['/api', '/assets'],
    createProxyMiddleware({
      target: BACKEND,
      changeOrigin: true,
    })
  );
};