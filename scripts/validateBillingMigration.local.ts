import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawn, spawnSync, type ChildProcess, type SpawnSyncOptionsWithStringEncoding } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import mysql, { type Connection } from 'mysql2/promise';
import { expireCompanyPlanOnConnection, startCompanyTrialOnConnection } from '../server/src/subscriptionState.js';

// This validator intentionally ignores .env and all DB_* / STAGING_DB_* values.
const DATABASE = 'oportuna_billing_test';
const TARGET_MIGRATION = '028_uf_checkout_trials.sql';
const externalMysql8Socket = process.argv.includes('--mysql8-socket');
const requestedSocket = process.env.BILLING_TEST_MYSQL_SOCKET?.trim();
const expectedHostname = process.env.BILLING_TEST_MYSQL_HOSTNAME?.trim();
const repoRoot = process.cwd();
const migrationDirectory = resolve(repoRoot, 'server/migrations');
const username = process.env.USER || 'nobody';
const mysqlBinary = 'mysqld';
const mysqlAdminBinary = 'mysqladmin';
const safeEnv = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: tmpdir(), TMPDIR: tmpdir(), USER: username, LOGNAME: username };

function requireBinary(binary: string, args: string[]): string {
  const result = spawnSync(binary, args, { encoding: 'utf8', env: safeEnv });
  if (result.error || result.status !== 0) throw new Error(`${binary} no está disponible; instala MySQL Server local (8.0+) para repetir esta validación.`);
  return `${result.stdout}${result.stderr}`.trim();
}

function run(binary: string, args: string[], options: Omit<SpawnSyncOptionsWithStringEncoding, 'encoding'> = {}): string {
  const result = spawnSync(binary, args, { encoding: 'utf8', env: safeEnv, ...options });
  if (result.error || result.status !== 0) {
    const detail = String(result.stderr || result.error?.message || '').replace(/[\r\n]+/g, ' ').slice(0, 300);
    throw new Error(`${binary} falló (${result.status ?? 'sin estado'}): ${detail}`);
  }
  return result.stdout;
}

function listMigrations(): string[] {
  return readdirSync(migrationDirectory)
    .filter((name: string) => /^\d{3}_.+\.sql$/.test(name) && !name.endsWith('.down.sql'))
    .sort((left, right) => Number(left.slice(0, 3)) - Number(right.slice(0, 3)) || left.localeCompare(right));
}

function migrationSql(name: string): string {
  return readFileSync(join(migrationDirectory, name), 'utf8')
    .replace(/^\s*CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS\s+oportuna[^;]*;\s*/im, '')
    .replace(/^\s*USE\s+oportuna\s*;\s*/gim, '')
    .trim();
}

if (externalMysql8Socket) {
  if (!requestedSocket || !expectedHostname) throw new Error('El modo --mysql8-socket requiere BILLING_TEST_MYSQL_SOCKET y BILLING_TEST_MYSQL_HOSTNAME.');
  if (!existsSync(requestedSocket)) throw new Error('No existe el socket MySQL indicado; no se aplicó ninguna migración.');
  const socketDirectory = realpathSync(dirname(requestedSocket));
  const socketRoot = dirname(socketDirectory);
  if (basename(socketDirectory) !== 'socket' || !/^oportuna-billing-mysql8-[a-z0-9-]+$/i.test(basename(socketRoot))) {
    throw new Error('El socket debe estar dentro de /tmp/oportuna-billing-mysql8-<id>/socket, creado solo para esta validación.');
  }
  if (!/^oportuna-billing-mysql8-[a-z0-9-]+$/i.test(expectedHostname)) throw new Error('BILLING_TEST_MYSQL_HOSTNAME debe identificar el contenedor temporal MySQL 8.');
} else {
  const mysqlVersion = requireBinary(mysqlBinary, ['--version']);
  if (!/Ver\s+8\./.test(mysqlVersion) || /mariadb/i.test(mysqlVersion)) {
    throw new Error(`Se requiere MySQL Server 8.0.16 o posterior; para otro binario use el modo de socket temporal MySQL 8. Se detectó: ${mysqlVersion}`);
  }
  requireBinary(mysqlAdminBinary, ['--version']);
}

const migrations = listMigrations();
assert.ok(migrations.includes(TARGET_MIGRATION), `${TARGET_MIGRATION} debe existir en el checkout.`);
const migrationIndex = migrations.indexOf(TARGET_MIGRATION);
const priorMigrations = migrations.slice(0, migrationIndex);
const temporaryRoot = mkdtempSync(join(tmpdir(), 'oportuna-billing-migration-'));
chmodSync(temporaryRoot, 0o700);
const dataDirectory = join(temporaryRoot, 'data');
const socketPath = join(temporaryRoot, 'mysql.sock');
const pidPath = join(temporaryRoot, 'mysqld.pid');
const errorLog = join(temporaryRoot, 'mysqld.log');
let daemon: ChildProcess | undefined;
let connection: Connection | undefined;

try {
  let activeSocket = socketPath;
  if (externalMysql8Socket) {
    activeSocket = requestedSocket!;
  } else {
    run(mysqlBinary, ['--no-defaults', '--initialize-insecure', `--user=${username}`, `--datadir=${dataDirectory}`, `--log-error=${errorLog}`]);
    daemon = spawn(mysqlBinary, [
      '--no-defaults', `--user=${username}`, `--datadir=${dataDirectory}`, `--socket=${socketPath}`,
      `--pid-file=${pidPath}`, `--log-error=${errorLog}`, '--skip-networking', '--mysqlx=0',
      '--innodb-buffer-pool-size=64M', '--max-connections=12',
    ], { stdio: 'ignore', env: safeEnv });

    const deadline = Date.now() + 45_000;
    let ready = false;
    while (Date.now() < deadline && !ready) {
      if (daemon.exitCode !== null) throw new Error('La instancia MySQL desechable terminó antes de iniciar; revisa soporte local para MySQL 8+.');
      const ping = spawnSync(mysqlAdminBinary, ['--protocol=SOCKET', `--socket=${socketPath}`, '--user=root', 'ping'], { encoding: 'utf8', env: safeEnv });
      ready = ping.status === 0;
      if (!ready) await delay(250);
    }
    if (!ready) throw new Error('La instancia MySQL local no inició por su socket temporal; no se aplicó ninguna migración.');
  }

  const deadline = Date.now() + (externalMysql8Socket ? 30_000 : 5_000);
  let lastConnectionError: unknown;
  while (!connection && Date.now() < deadline) {
    try { connection = await mysql.createConnection({ user: 'root', socketPath: activeSocket, multipleStatements: true, connectTimeout: 3000 }); }
    catch (error) { lastConnectionError = error; await delay(250); }
  }
  if (!connection) throw new Error(`No se pudo conectar al socket temporal MySQL${lastConnectionError instanceof Error ? `: ${lastConnectionError.message.slice(0, 180)}` : '.'}`);
  const activeConnection = connection;

  const [[server]] = await connection.query<any[]>('SELECT VERSION() version, @@hostname hostname, @@skip_networking skipNetworking, @@datadir dataDirectory');
  const versionMatch = String(server.version).match(/^(\d+)\.(\d+)\.(\d+)/);
  assert.ok(versionMatch && Number(versionMatch[1]) === 8 && (Number(versionMatch[2]) > 0 || Number(versionMatch[3]) >= 16), `Se requiere MySQL 8.0.16+; se detectó ${server.version}.`);
  if (externalMysql8Socket) {
    assert.equal(String(server.hostname), expectedHostname, 'El host MySQL debe coincidir con el nombre único del contenedor desechable.');
    assert.equal(String(server.dataDirectory).replace(/\\/g, '/'), '/var/lib/mysql/', 'El contenedor debe usar el datadir MySQL de la imagen aislado por tmpfs.');
  }
  const actualDataDirectory = externalMysql8Socket ? null : realpathSync(String(server.dataDirectory));
  const expectedRoot = externalMysql8Socket ? null : realpathSync(temporaryRoot);
  assert.equal(Number(server.skipNetworking), 1, 'El MySQL temporal debe tener la red TCP desactivada.');
  if (!externalMysql8Socket) assert.ok(actualDataDirectory!.startsWith(`${expectedRoot}/`), 'El datadir debe estar bajo el directorio temporal exclusivo.');

  const [existingDatabase] = await connection.execute<any[]>('SELECT SCHEMA_NAME FROM information_schema.schemata WHERE SCHEMA_NAME=?', [DATABASE]);
  assert.equal(existingDatabase.length, 0, `El esquema ${DATABASE} ya existe; no se modifica ni reutiliza una base preexistente.`);

  assert.equal(DATABASE, 'oportuna_billing_test', 'El nombre del esquema temporal es fijo y no se toma del entorno.');
  await connection.query(`CREATE DATABASE \`${DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  await connection.changeUser({ database: DATABASE });
  const [[target]] = await connection.query<any[]>('SELECT DATABASE() databaseName, @@skip_networking skipNetworking');
  assert.equal(target.databaseName, DATABASE, 'El esquema seleccionado debe ser exactamente el desechable local.');
  assert.equal(Number(target.skipNetworking), 1, 'La conexión debe continuar sin red TCP.');
  console.log(`Destino validado antes de DDL: socket local aislado, host ${server.hostname}, MySQL ${server.version}, esquema ${target.databaseName}, red TCP desactivada.`);

  for (const name of priorMigrations) {
    try {
      await connection.query(migrationSql(name));
    } catch (error) {
      throw new Error(`Falló ${name} en el esquema desechable: ${String(error).replace(/[\r\n]+/g, ' ').slice(0, 300)}`);
    }
  }

  // Synthetic legacy rows exist before 028 so the test verifies the ALTERs preserve them.
  await connection.query(`INSERT INTO companies (id,nombre_comercial) VALUES (900001,'Empresa de prueba local 028')`);
  await connection.query(`INSERT INTO app_users (id,email_normalized,password_hash) VALUES (900001,'qa-028@invalid.example','not-a-real-password-hash')`);
  await connection.query(`INSERT INTO company_subscriptions (company_id,plan,billing_period,changed_by) VALUES (900001,'vuela','annual',900001)`);
  await connection.query(`INSERT INTO company_plan_change_requests (company_id,requested_by,requested_plan,billing_period,status) VALUES (900001,900001,'brilla','annual','pending')`);

  // Test-only checksum guard. It is created only in this disposable schema and is not part of the production runner.
  await connection.query(`CREATE TABLE _local_migration_validation (
    filename VARCHAR(160) NOT NULL PRIMARY KEY,
    sha256 CHAR(64) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`);
  const targetSql = migrationSql(TARGET_MIGRATION);
  const checksum = createHash('sha256').update(readFileSync(join(migrationDirectory, TARGET_MIGRATION))).digest('hex');

  async function applyTargetOnce() {
    const [rows] = await activeConnection.execute<any[]>('SELECT sha256 FROM _local_migration_validation WHERE filename=?', [TARGET_MIGRATION]);
    if (rows.length) {
      assert.equal(rows[0].sha256, checksum, 'Si cambia el archivo después de aplicarlo, se detiene en lugar de reaplicarlo.');
      return 'already-applied-same-checksum';
    }
    await activeConnection.query(targetSql);
    await activeConnection.execute('INSERT INTO _local_migration_validation (filename,sha256) VALUES (?,?)', [TARGET_MIGRATION, checksum]);
    return 'applied';
  }

  assert.equal(await applyTargetOnce(), 'applied');
  assert.equal(await applyTargetOnce(), 'already-applied-same-checksum');

  // Recheck preservation after running 028 on disposable legacy rows.
  const [[subscription]] = await connection.query<any[]>('SELECT plan,billing_period,status FROM company_subscriptions WHERE company_id=900001');
  const [[request]] = await connection.query<any[]>('SELECT requested_plan,billing_period,status FROM company_plan_change_requests WHERE company_id=900001');
  assert.deepEqual(subscription, { plan: 'vuela', billing_period: 'annual', status: 'active' });
  assert.deepEqual(request, { requested_plan: 'brilla', billing_period: 'annual', status: 'pending' });

  await connection.query(`INSERT INTO companies (id,nombre_comercial) VALUES (900002,'Empresa de prueba de trial local')`);
  await connection.query(`INSERT INTO app_users (id,email_normalized,password_hash) VALUES (900002,'qa-trial-028@invalid.example','not-a-real-password-hash')`);
  await connection.query(`INSERT INTO company_subscriptions (company_id,plan,billing_period,changed_by) VALUES (900002,'crece','monthly',900002)`);
  await connection.beginTransaction();
  assert.equal(await startCompanyTrialOnConnection(connection, 900002, 900002, 'escala'), 'started');
  await connection.commit();
  const [[trial]] = await connection.query<any[]>(`SELECT plan,status,billing_period,trial_started_at,trial_ends_at,paid_until,
    TIMESTAMPDIFF(DAY,trial_started_at,trial_ends_at) trialDays FROM company_subscriptions WHERE company_id=900002`);
  assert.equal(trial.plan, 'escala');
  assert.equal(trial.status, 'trialing');
  assert.equal(trial.billing_period, 'monthly');
  assert.equal(Number(trial.trialDays), 30);
  assert.equal(trial.paid_until, null);
  const [[noCard]] = await connection.query<any[]>('SELECT COUNT(*) total FROM company_flow_customers WHERE company_id=900002');
  assert.equal(Number(noCard.total), 0, 'El trial no registra ni exige una tarjeta.');
  await connection.beginTransaction();
  assert.equal(await startCompanyTrialOnConnection(connection, 900002, 900002, 'pro'), 'ineligible', 'No se puede iniciar otro trial.');
  await connection.commit();
  await connection.execute('UPDATE company_subscriptions SET trial_ends_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 SECOND) WHERE company_id=900002');
  await expireCompanyPlanOnConnection(connection, 900002);
  const [[expiredTrial]] = await connection.query<any[]>('SELECT plan,status FROM company_subscriptions WHERE company_id=900002');
  assert.deepEqual(expiredTrial, { plan: 'crece', status: 'free' }, 'Sin pago confirmado, el trial vencido vuelve a Crece.');
  const [[companyPreserved]] = await connection.query<any[]>('SELECT COUNT(*) total FROM companies WHERE id=900002');
  assert.equal(Number(companyPreserved.total), 1, 'El vencimiento no borra datos de la empresa.');

  const [requiredObjects] = await connection.query<any[]>(`SELECT table_name objectName,'TABLE' objectType FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name IN ('company_checkout_quotes','company_flow_customers')
    UNION ALL SELECT column_name,'COLUMN' FROM information_schema.columns WHERE table_schema=DATABASE()
      AND ((table_name='company_subscriptions' AND column_name IN ('billing_period','status','trial_started_at','trial_ends_at','paid_until'))
        OR (table_name='company_plan_change_requests' AND column_name='requested_plan'))`);
  const objectKeys = new Set(requiredObjects.map((row) => `${row.objectType}:${row.objectName}`));
  for (const name of ['company_checkout_quotes','company_flow_customers']) assert.ok(objectKeys.has(`TABLE:${name}`), `Falta la tabla ${name}`);
  for (const name of ['billing_period','status','trial_started_at','trial_ends_at','paid_until']) assert.ok(objectKeys.has(`COLUMN:${name}`), `Falta company_subscriptions.${name}`);
  assert.ok(objectKeys.has('COLUMN:requested_plan'), 'Falta company_plan_change_requests.requested_plan.');
  const [[ledger]] = await connection.query<any[]>('SELECT filename,sha256 FROM _local_migration_validation WHERE filename=?', [TARGET_MIGRATION]);
  assert.equal(ledger.sha256, checksum);
  console.log(`PASS: ${priorMigrations.length} migraciones previas aplicadas localmente; ${TARGET_MIGRATION} aplicada una vez y segunda solicitud omitida por checksum; tablas/columnas de pagos verificadas; Vuela/Brilla conservados; trial de 30 días sin tarjeta y vencimiento sin pago pasa a Crece sin borrar empresa.`);
} finally {
  if (connection) await connection.end().catch(() => {});
  if (daemon && daemon.exitCode === null) {
    const activeDaemon = daemon;
    spawnSync(mysqlAdminBinary, ['--protocol=SOCKET', `--socket=${socketPath}`, '--user=root', 'shutdown'], { encoding: 'utf8', env: safeEnv, timeout: 10000 });
    if (activeDaemon.exitCode === null) activeDaemon.kill('SIGTERM');
    await new Promise<void>((resolveExit) => {
      if (activeDaemon.exitCode !== null) return resolveExit();
      activeDaemon.once('exit', resolveExit);
      setTimeout(resolveExit, 5000).unref();
    });
  }
  rmSync(temporaryRoot, { recursive: true, force: true });
}
