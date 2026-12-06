import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fixedEnvironment } from './deploy/sharkasp/sharkasp-runtime-config.mjs';

const appRoot = dirname(fileURLToPath(import.meta.url));
const entrypoint = join(appRoot, 'dist-server', 'server', 'src', 'index.js');

function fail(message) {
  process.stderr.write(`[oportuna-iis-startup] ERROR: ${message}\n`);
  process.exit(1);
}

const privateVariableNames = [
  'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'MERCADOPUBLICO_TICKET', 'SYNC_API_TOKEN', 'GROQ_API_KEY',
  'APP_PUBLIC_URL', 'CLIENT_ORIGIN', 'FLOW_ENV', 'FLOW_SANDBOX_API_KEY', 'FLOW_SANDBOX_SECRET_KEY', 'DB_SSL_SHARKASP_COMPAT',
  'FLOW_API_KEY', 'FLOW_SECRET_KEY',
  'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USERNAME', 'SMTP_PASSWORD', 'SMTP_FROM',
  'SMTP_HELO_NAME', 'SMTP_TIMEOUT_MS',
];
const allowedPrivateVariables = new Set(privateVariableNames);
const flowCredentialSets = {
  sandbox: ['FLOW_SANDBOX_API_KEY', 'FLOW_SANDBOX_SECRET_KEY'],
  production: ['FLOW_API_KEY', 'FLOW_SECRET_KEY'],
};

function isInside(candidate, parent) {
  const rel = relative(parent, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

export function loadPrivateSecrets({ secretPath: suppliedPath, root = appRoot, env = process.env, platform = process.platform, runtimeConfig = fixedEnvironment } = {}) {
  const configuredPath = env.OPORTUNA_PRIVATE_SECRETS_PATH?.trim();
  const isolatedStaging = env.OPORTUNA_DEPLOYMENT_PROFILE === 'isolated-staging';
  const defaultSecretPath = resolve(root, '..', 'oportuna-private', 'secrets.json');
  // All private values, including Flow, must come only from the private file.
  for (const name of privateVariableNames) delete env[name];
  if (isolatedStaging) {
    if (!configuredPath) return { error: 'Staging requiere una ruta privada de secretos exclusiva.' };
  }
  const secretPath = suppliedPath ? resolve(suppliedPath) : configuredPath
    ? resolve(root, configuredPath)
    : defaultSecretPath;
  const comparableSecretPath = platform === 'win32' ? secretPath.toLowerCase() : secretPath;
  const comparableDefaultPath = platform === 'win32' ? defaultSecretPath.toLowerCase() : defaultSecretPath;
  if (isolatedStaging && comparableSecretPath === comparableDefaultPath) {
    return { error: 'Staging debe usar un archivo de secretos separado del sitio compartido.' };
  }
  if (!existsSync(secretPath)) {
    return { error: isolatedStaging ? 'No existe el archivo privado dedicado a staging.' : 'No existe el archivo privado requerido para el sitio.' };
  }
  const stat = lstatSync(secretPath);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size < 2 || stat.size > 8192) {
    return { error: 'El archivo privado debe ser un archivo regular, pequeño y no ser un enlace.' };
  }
  if (platform !== 'win32' && (stat.mode & 0o077) !== 0) {
    return { error: 'En sistemas POSIX el archivo privado debe tener permisos 0600.' };
  }
  const actualPath = realpathSync(secretPath);
  if (isInside(actualPath, realpathSync(root))) return { error: 'El archivo privado debe estar fuera de la raíz web de Liciapp.' };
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
    if (typeof value !== 'string' || !value.trim()) return { error: 'El archivo privado contiene un valor vacío o no textual.' };
  }
  const missingRuntimeSettings = ['APP_PUBLIC_URL', 'CLIENT_ORIGIN', 'FLOW_ENV'].filter((name) => !values[name]?.trim());
  if (missingRuntimeSettings.length) return { error: `Faltan valores privados de runtime: ${missingRuntimeSettings.join(', ')}.` };
  try {
    const publicUrl = new URL(values.APP_PUBLIC_URL);
    const origins = values.CLIENT_ORIGIN.split(',').map((origin) => new URL(origin.trim()));
    if (publicUrl.protocol !== 'https:' || origins.some((origin) => origin.protocol !== 'https:')) throw new Error('invalid protocol');
  } catch {
    return { error: 'APP_PUBLIC_URL y CLIENT_ORIGIN privados deben contener URLs HTTPS válidas.' };
  }
  for (const [name, value] of Object.entries(values)) env[name] = value;
  const missingDatabaseSettings = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER'].filter((name) => !values[name]?.trim());
  if (missingDatabaseSettings.length) return { error: `Faltan parámetros privados de conexión a base de datos: ${missingDatabaseSettings.join(', ')}.` };
  if (!/^\d+$/.test(values.DB_PORT) || Number(values.DB_PORT) < 1 || Number(values.DB_PORT) > 65535) return { error: 'DB_PORT privado debe ser un puerto válido.' };
  const flowMode = values.FLOW_ENV;
  const sandboxPresent = flowCredentialSets.sandbox.map((name) => Boolean(values[name]?.trim()));
  const productionPresent = flowCredentialSets.production.map((name) => Boolean(values[name]?.trim()));
  const anyFlowConfig = sandboxPresent.some(Boolean) || productionPresent.some(Boolean);
  if (runtimeConfig.FLOW_ENV && values.FLOW_ENV !== runtimeConfig.FLOW_ENV) {
    return { error: 'FLOW_ENV del archivo privado no coincide con el entorno fijo del proceso.' };
  }
  if (!['sandbox', 'production'].includes(flowMode)) return { error: 'FLOW_ENV debe ser sandbox o production.' };
  if (sandboxPresent[0] !== sandboxPresent[1] || productionPresent[0] !== productionPresent[1]) {
    return { error: 'La configuración de Flow está incompleta; cada entorno requiere su par de claves.' };
  }
  const selectedPresent = flowMode === 'production' ? productionPresent : sandboxPresent;
  const otherPresent = flowMode === 'production' ? sandboxPresent : productionPresent;
  if (anyFlowConfig && !selectedPresent.every(Boolean)) {
    return { error: `Faltan ambas credenciales privadas de Flow para ${flowMode}.` };
  }
  if (otherPresent.some(Boolean)) return { error: 'La configuración de Flow es ambigua: el archivo debe contener solo las claves del entorno seleccionado.' };
  env.FLOW_ENV = flowMode;
  return { source: 'private_file' };
}
function safeError(error) {
  let message = error instanceof Error ? `${error.name}: ${error.message}` : 'Error de inicio no clasificado';
  for (const name of privateVariableNames) {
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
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
}
