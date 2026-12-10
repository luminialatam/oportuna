import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';

export function publicPageIndex(frontendDirectory: string, pathname: string): string | null {
  if (!pathname.startsWith('/') || pathname === '/api' || pathname.startsWith('/api/') || pathname === '/app' || pathname.startsWith('/app/')) {
    return null;
  }
  const segments = pathname.split('/').filter(Boolean);
  if (!segments.length || segments.some(segment => segment === '.' || segment === '..' || segment.includes('\\'))) return null;

  const root = resolve(frontendDirectory);
  const publicSegments = segments.join('/') === 'faq' ? ['ayuda'] : segments;
  const candidate = resolve(root, ...publicSegments, 'index.html');
  if (!candidate.startsWith(`${root}${sep}`)) return null;
  return existsSync(candidate) ? candidate : null;
}
