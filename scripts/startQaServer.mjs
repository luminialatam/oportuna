import { spawn } from 'node:child_process';
import { qaServerEnvironment } from './qaServerEnvironment.mjs';

const child = spawn(process.execPath, [
  '--import',
  'tsx',
  'server/src/index.ts',
], {
  cwd: process.cwd(),
  stdio: 'inherit',
  env: {
    ...qaServerEnvironment(process.env),
    APP_ENV: process.env.APP_ENV || 'development',
    PROCESS_ROLE: 'web',
    PORT: '4001',
    DB_NAME: 'oportuna_unify_smoke_20261201',
    NODE_USE_ENV_PROXY: '1',
  },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => child.kill(signal));
}

child.once('error', (error) => {
  console.error(`[qa-server] no se pudo iniciar (${error.name})`);
  process.exitCode = 1;
});
child.once('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
