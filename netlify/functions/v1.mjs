import serverless from 'serverless-http';
import { createExpressApp } from '../../src/server/expressServer.mjs';

const app = createExpressApp({
  persistFile: null,
  serveStatic: false,
});

// Netlify rewrites retain this function prefix in the Lambda event path.
// serverless-http strips it so Express receives the original /api/... path.
export const handler = serverless(app, {
  basePath: '/.netlify/functions/v1',
});
