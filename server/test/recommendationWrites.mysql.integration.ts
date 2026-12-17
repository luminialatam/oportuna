import assert from 'node:assert/strict';
import pool from '../src/db.js';
import { writeRecommendationStates } from '../src/opportunityFeedService.js';

// Only the disposable CI database is permitted. The temporary table shadows
// the real table on this connection and disappears when the connection closes.
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.DB_HOST !== '127.0.0.1' || process.env.DB_NAME !== 'oportuna') {
  throw new Error('Esta prueba solo se ejecuta en MySQL aislado de CI.');
}
const connection = await pool.getConnection();
try {
  await connection.query(`CREATE TEMPORARY TABLE company_user_opportunity_states (
    company_id BIGINT NOT NULL, user_id BIGINT NOT NULL, codigo_externo VARCHAR(100) NOT NULL,
    first_recommended_at DATETIME NULL, read_at DATETIME NULL, dismissed_at DATETIME NULL,
    UNIQUE KEY (company_id,user_id,codigo_externo)
  ) ENGINE=InnoDB`);
  await connection.query("INSERT INTO company_user_opportunity_states VALUES (77,7,'SIM-0',DATE_SUB(UTC_DATE(),INTERVAL 14 DAY),UTC_TIMESTAMP(),NULL)");
  const codes = Array.from({ length: 205 }, (_, index) => `SIM-${index}`);
  await writeRecommendationStates(77, 7, codes, (sql, values) => connection.execute(sql, values));
  const [rows] = await connection.query<any[]>(`SELECT COUNT(*) total,
    SUM(first_recommended_at>=DATE_SUB(UTC_DATE(),INTERVAL WEEKDAY(UTC_DATE()) DAY)) current_week,
    SUM(read_at IS NOT NULL) read_count FROM company_user_opportunity_states WHERE company_id=77 AND user_id=7`);
  assert.equal(Number(rows[0].total), 205);
  assert.equal(Number(rows[0].current_week), 205);
  assert.equal(Number(rows[0].read_count), 1);
  await connection.query("UPDATE company_user_opportunity_states SET first_recommended_at=DATE_ADD(DATE_SUB(UTC_DATE(),INTERVAL WEEKDAY(UTC_DATE()) DAY), INTERVAL 1 HOUR) WHERE codigo_externo='SIM-0'");
  const [before] = await connection.query<any[]>("SELECT first_recommended_at stamp FROM company_user_opportunity_states WHERE codigo_externo='SIM-0'");
  await writeRecommendationStates(77, 7, ['SIM-0'], (sql, values) => connection.execute(sql, values));
  const [after] = await connection.query<any[]>("SELECT first_recommended_at stamp FROM company_user_opportunity_states WHERE codigo_externo='SIM-0'");
  assert.equal(String(after[0].stamp), String(before[0].stamp));
  await writeRecommendationStates(88, 7, ['SIM-0'], (sql, values) => connection.execute(sql, values));
  const [isolated] = await connection.query<any[]>("SELECT COUNT(*) total FROM company_user_opportunity_states WHERE codigo_externo='SIM-0'");
  assert.equal(Number(isolated[0].total), 2);
  console.log('PASS MySQL: batch upsert, weekly refresh, read state and company isolation');
} finally {
  connection.destroy();
  await pool.end();
}
