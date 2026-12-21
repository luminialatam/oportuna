import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fixedEnvironment } from './sharkasp-runtime-config.mjs';

const appRoot = dirname(fileURLToPath(import.meta.url));
const entrypoint = join(appRoot, 'dist-server', 'server', 'src', 'index.js');

function fail(message) {
  process.stderr.write(`[oportuna-iis-startup] ERROR: ${message}\n`);
  process.exit(1);
}

const privateVariableNames = [
  'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_SSL_SHARKASP_COMPAT', 'CLIENT_ORIGIN', 'ENRICHMENT_WORKER_ENABLED',
  'DB_PASSWORD', 'MERCADOPUBLICO_TICKET', 'SYNC_API_TOKEN', 'GROQ_API_KEY',
  'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USERNAME', 'SMTP_PASSWORD', 'SMTP_FROM',
  'SMTP_HELO_NAME', 'SMTP_TIMEOUT_MS',
];
// Production credentials remain inert. Sandbox requires a separate explicit opt-in.
const inertPrivateVariableNames = new Set([
  'APP_PUBLIC_URL', 'FLOW_ENV', 'FLOW_API_KEY', 'FLOW_SECRET_KEY',
  'FLOW_PRODUCTION_API_KEY', 'FLOW_PRODUCTION_SECRET_KEY',
  'FLOW_SANDBOX_API_KEY', 'FLOW_SANDBOX_SECRET_KEY',
  'FLOW_PRODUCTION_ACTIONS_ENABLED',
  'FLOW_SANDBOX_ENABLED', 'FLOW_SANDBOX_PUBLIC_URL',
]);
const allowedPrivateVariables = new Set([...privateVariableNames, ...inertPrivateVariableNames]);

function isInside(candidate, parent) {
  const rel = relative(parent, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function loadPrivateSecrets() {
  const configuredPath = process.env.OPORTUNA_PRIVATE_SECRETS_PATH?.trim();
  const isolatedStaging = process.env.OPORTUNA_DEPLOYMENT_PROFILE === 'isolated-staging';
  const defaultSecretPath = resolve(appRoot, '..', 'oportuna-private', 'secrets.json');
  if (isolatedStaging) {
    if (!configuredPath) return { error: 'Staging requiere una ruta privada de secretos exclusiva.' };
    for (const name of privateVariableNames) delete process.env[name];
  }
  const secretPath = configuredPath
    ? resolve(appRoot, configuredPath)
    : defaultSecretPath;
  const comparableSecretPath = process.platform === 'win32' ? secretPath.toLowerCase() : secretPath;
  const comparableDefaultPath = process.platform === 'win32' ? defaultSecretPath.toLowerCase() : defaultSecretPath;
  if (isolatedStaging && comparableSecretPath === comparableDefaultPath) {
    return { error: 'Staging debe usar un archivo de secretos separado del sitio compartido.' };
  }
  if (!existsSync(secretPath)) {
    return isolatedStaging
      ? { error: 'No existe el archivo privado dedicado a staging.' }
      : { source: 'process_environment' };
  }
  const stat = lstatSync(secretPath);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size < 2 || stat.size > 8192) {
    return { error: 'El archivo privado debe ser un archivo regular, pequeño y no ser un enlace.' };
  }
  if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) {
    return { error: 'En sistemas POSIX el archivo privado debe tener permisos 0600.' };
  }
  const actualPath = realpathSync(secretPath);
  if (isInside(actualPath, realpathSync(appRoot))) return { error: 'El archivo privado debe estar fuera de la raíz web de Liciapp.' };
  let values;
  try {
    values = JSON.parse(readFileSync(actualPath, 'utf8'));
  } catch {
    return { error: 'El archivo privado no es JSON válido o no pudo leerse.' };
  }
  if (!values || typeof values !== 'object' || Array.isArray(values)) return { error: 'El archivo privado debe ser un objeto JSON.' };
  if (Object.keys(values).some((name) => !allowedPrivateVariables.has(name))) {
    return { error: 'El archivo privado contiene campos no permitidos.' };
  }
  for (const [name, value] of Object.entries(values)) {
    if (inertPrivateVariableNames.has(name)) {
      if (value != null && typeof value !== 'string') return { error: 'El archivo privado contiene un valor no textual.' };
      continue;
    }
    if (typeof value !== 'string' || !value.trim()) return { error: 'El archivo privado contiene un valor vacío o no textual.' };
  }
  for (const [name, value] of Object.entries(values)) {
    if (!inertPrivateVariableNames.has(name)) process.env[name] = value;
  }
  if (values.FLOW_SANDBOX_ENABLED === 'true') {
    for (const name of ['FLOW_SANDBOX_ENABLED', 'FLOW_SANDBOX_API_KEY', 'FLOW_SANDBOX_SECRET_KEY', 'FLOW_SANDBOX_PUBLIC_URL']) {
      if (typeof values[name] === 'string' && values[name].trim()) process.env[name] = values[name];
      else delete process.env[name];
    }
  } else {
    for (const name of ['FLOW_SANDBOX_ENABLED', 'FLOW_SANDBOX_API_KEY', 'FLOW_SANDBOX_SECRET_KEY', 'FLOW_SANDBOX_PUBLIC_URL']) delete process.env[name];
  }
  return { source: 'private_file' };
}
function safeError(error) {
  let message = error instanceof Error ? `${error.name}: ${error.message}` : 'Error de inicio no clasificado';
  for (const name of [...privateVariableNames, ...inertPrivateVariableNames]) {
    const value = process.env[name];
    if (value) message = message.split(value).join('[redacted]');
  }
  message = message.replace(/(password|ticket|token|api[_-]?key|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]');
  return message.replace(/[\r\n]+/g, ' ').slice(0, 400);
}

function diagnostic(code, detail = '') {
  const safeDetail = detail ? ` detail=${detail.replace(/[\r\n]+/g, ' ').slice(0, 400)}` : '';
  process.stderr.write(`[oportuna-iis-startup] status=failed code=${code}${safeDetail}\n`);
  process.exit(1);
}

if (process.platform !== 'win32' || process.arch !== 'x64') {
  fail('Este archivo es para Node.js Application de SharkASP en Windows x64; Railpack debe iniciar con npm start.');
}

const port = process.env.HTTP_PLATFORM_PORT?.trim() || process.env.PORT?.trim();
if (!port || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  diagnostic('DYNAMIC_PORT_INVALID');
}
if (!existsSync(entrypoint) || !existsSync(join(appRoot, 'dist', 'index.html'))) {
  diagnostic('BUILD_FILES_MISSING');
}

const portSource = process.env.HTTP_PLATFORM_PORT?.trim() ? 'HTTP_PLATFORM_PORT' : 'PORT';
process.env.PORT = port;
Object.assign(process.env, fixedEnvironment);
// Do not let a deployed .env file silently override the Node App's environment.
process.env.DOTENV_CONFIG_PATH = join(appRoot, '.oportuna-dotenv-disabled');
const privateSecrets = loadPrivateSecrets();
if (privateSecrets.error) diagnostic('PRIVATE_CONFIG_INVALID', privateSecrets.error);
process.stdout.write(`[oportuna-iis-startup] phase=secrets source=${privateSecrets.source}.\n`);
process.stdout.write(`[oportuna-iis-startup] phase=preflight node=${process.versions.node}; host=win32/x64; port_source=${portSource}; port=valid; bind=loopback; build=present.\n`);

try {
  const { loadRuntimeConfig } = await import(pathToFileURL(join(appRoot, 'dist-server', 'server', 'src', 'runtimeConfig.js')).href);
  loadRuntimeConfig();
} catch (error) {
  diagnostic('RUNTIME_CONFIG_INVALID', safeError(error));
}

try {
  await import('argon2');
  process.stdout.write('[oportuna-iis-startup] phase=native-dependencies status=ready argon2=loaded.\n');
} catch (error) {
  diagnostic('ARGON2_LOAD_FAILED', safeError(error));
}

process.once('uncaughtException', (error) => diagnostic('UNCAUGHT_EXCEPTION', safeError(error)));
process.once('unhandledRejection', (error) => diagnostic('UNHANDLED_REJECTION', safeError(error)));

try {
  await import(pathToFileURL(entrypoint).href);
  process.stdout.write('[oportuna-iis-startup] phase=entrypoint status=loaded.\n');
} catch (error) {
  diagnostic('SERVER_IMPORT_FAILED', safeError(error));
}
