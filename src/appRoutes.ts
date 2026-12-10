const APP_ORIGIN = 'https://leasy.invalid';

export function appRouteFromReturnTo(value: string | null): string | null {
  if (!value) return null;
  let destination: URL;
  try {
    destination = new URL(value, APP_ORIGIN);
  } catch {
    return null;
  }
  if (destination.origin !== APP_ORIGIN) return null;
  if (destination.pathname !== '/app' && !destination.pathname.startsWith('/app/')) return null;
  const appPath = destination.pathname.slice('/app'.length) || '/';
  if (appPath.startsWith('//') || appPath.includes('\\')) return null;
  return `${appPath}${destination.search}${destination.hash}`;
}

export function appLoginPath(destination: string): string {
  const safeDestination = new URL(destination, APP_ORIGIN);
  const path = `${safeDestination.pathname}${safeDestination.search}${safeDestination.hash}`;
  return `/login?returnTo=${encodeURIComponent(path)}`;
}
