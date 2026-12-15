import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Runs the files in /api as local endpoints during `npm run dev` / `npm run preview`,
// so you don't need the Vercel CLI. Keys are read from your local .env file (server side only).
function localApi(mode) {
  const mount = (server) => {
    // Make every .env value (not just VITE_*) available to the API functions, like Vercel does.
    const env = loadEnv(mode, process.cwd(), '');
    for (const [key, value] of Object.entries(env)) if (process.env[key] === undefined) process.env[key] = value;

    server.middlewares.use('/api', async (req, res, next) => {
      const route = (req.url || '').split('?')[0].replace(/^\/+|\/+$/g, '');
      if (!/^[a-z]+$/.test(route)) return next();
      try {
        if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 200_000) throw new Error('Request body too large');
            chunks.push(chunk);
          }
          const raw = Buffer.concat(chunks).toString('utf8');
          try {
            req.body = raw ? JSON.parse(raw) : {};
          } catch {
            req.body = null;
          }
        }
        const mod = await (server.ssrLoadModule ? server.ssrLoadModule(`/api/${route}.js`) : import(`./api/${route}.js`));
        await mod.default(req, res);
      } catch (error) {
        if (error?.code === 'ERR_MODULE_NOT_FOUND' || /Failed to load url|Cannot find module/.test(String(error?.message))) return next();
        console.error(`Local API error on /api/${route}:`, error?.message || error);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
        }
        res.end(JSON.stringify({ error: 'The local API hit a problem. Check the terminal for details.' }));
      }
    });
  };
  return { name: 'debate-local-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), localApi(mode)],
}));
