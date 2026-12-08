'use strict';

// Vercel serverless entry point.
// Exports the Express app as the request handler (fixes:
// "Invalid export found in module ... The default export must be a function or server").
module.exports = require('../src/app').app;
