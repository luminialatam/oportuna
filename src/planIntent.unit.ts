import assert from 'node:assert/strict';
import { clearPlanIntent, getPlanIntent } from './planIntent';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

const storage = new MemoryStorage();
const now = 1_800_000_000_000;
assert.equal(getPlanIntent('?plan=pro&intent=register', storage, now), 'pro', 'el CTA conserva un plan canónico');
assert.equal(getPlanIntent('?verifyEmail=opaque-token', storage, now + 1000), 'pro', 'la intención sobrevive a la verificación en otra pestaña del mismo origen');
assert.equal(getPlanIntent('?plan=admin&intent=register', storage, now + 2000), null, 'un plan manipulado no es aceptado');
assert.equal(getPlanIntent('', storage, now + 2000), null, 'un parámetro inválido también elimina la intención previa');
assert.equal(getPlanIntent('?plan=escala', storage, now), 'escala');
assert.equal(getPlanIntent('', storage, now + 24 * 60 * 60 * 1000 + 1), null, 'la intención expira después de 24 horas');
assert.equal(getPlanIntent('?plan=crece', storage, now), 'crece');
clearPlanIntent(storage);
assert.equal(getPlanIntent('', storage, now + 1), null, 'la intención se puede consumir al llegar a la pantalla de suscripción');
console.log('Plan intent: canonical validation, verification handoff, expiry, invalid parameter rejection and clearing passed.');
