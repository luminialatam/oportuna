import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const publicSite = resolve(process.cwd(), 'Leasy.cl/dist');
const publicMimeTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};
export default defineConfig({
  base: '/app/',
  build: { outDir: 'dist/app', emptyOutDir: true },
  plugins: [
    react(),
    {
      name: 'leasy-public-root-preview',
      configureServer(server) {
        server.middlewares.use(async (request, response, next) => {
          const requestUrl = new URL(request.url ?? '/', 'http://localhost');
          let pathname: string;
          try { pathname = decodeURIComponent(requestUrl.pathname); } catch { response.statusCode = 400; response.end(); return; }
          if (pathname === '/app') {
            response.statusCode = 308;
            response.setHeader('Location', `/app/${requestUrl.search}`);
            response.end();
            return;
          }
          if (pathname === '/api' || pathname.startsWith('/api/') || pathname.startsWith('/app/')) {
            next();
            return;
          }
          if (request.method !== 'GET' && request.method !== 'HEAD') { next(); return; }
          const filePath = resolve(publicSite, `.${pathname}`);
          if (filePath !== publicSite && !filePath.startsWith(`${publicSite}${sep}`)) { next(); return; }
          try {
            let info = await stat(filePath);
            let resolvedPath = filePath;
            if (info.isDirectory()) {
              if (pathname !== '/' && !pathname.endsWith('/')) {
                response.statusCode = 308;
                response.setHeader('Location', `${pathname}/${requestUrl.search}`);
                response.end();
                return;
              }
              resolvedPath = resolve(filePath, 'index.html');
              info = await stat(resolvedPath);
            }
            if (!info.isFile()) { next(); return; }
            response.statusCode = 200;
            response.setHeader('Content-Type', publicMimeTypes[extname(resolvedPath).toLowerCase()] ?? 'application/octet-stream');
            response.setHeader('Content-Length', String(info.size));
            if (request.method === 'HEAD') response.end();
            else response.end(await readFile(resolvedPath));
          } catch { next(); }
        });
      },
    },
    {
      name: 'canonical-localhost-origin',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.headers.host?.split(':')[0] === 'localhost') {
            response.statusCode = 308;
            response.setHeader('Location', `http://127.0.0.1:5180${request.url ?? '/'}`);
            response.end();
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5180,
    strictPort: true,
    allowedHosts: ['roaming-hazily-conjuror.ngrok-free.dev'],
    proxy: { '/api': 'http://127.0.0.1:4001' },
  },
});
