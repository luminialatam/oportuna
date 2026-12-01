# Validación local de migración 028 y pagos

## Alcance y aislamiento

La validación de staging exige MySQL 8.0.16–8.x. El validador tiene dos modos: crea su propia instancia local por socket cuando `mysqld` es MySQL 8.0.16+, o se conecta por un socket Unix explícito a un contenedor efímero con `--mysql8-socket`. Ambos modos verifican versión, `@@skip_networking=1`, host y el esquema fijo `oportuna_billing_test`; nunca leen `.env`, `DB_*` ni `STAGING_DB_*`. El esquema debe ser nuevo: si ya existe, el script se detiene sin reutilizarlo ni borrarlo.

Para MySQL local 8, ejecuta `npm run validate:billing-migration:local`. Esta sesión tiene MySQL 9.7.1, que se rechaza deliberadamente porque no prueba compatibilidad con el runner de staging. Docker no está instalado, así que el modo MySQL 8 por contenedor no se pudo ejecutar aquí.

También está preparado el workflow manual **Billing migration MySQL 8 validation** en `.github/workflows/billing-mysql8-validation.yml`. El archivo aún debe llegar a GitHub antes de que Actions pueda registrarlo. Después de publicar esta rama, ejecútalo desde la raíz local con:

```bash
gh workflow run billing-mysql8-validation.yml --ref codex/finish-oportuna-today
sleep 5
RUN_ID="$(gh run list --workflow billing-mysql8-validation.yml --branch codex/finish-oportuna-today --limit 1 --json databaseId --jq '.[0].databaseId')"
test -n "$RUN_ID"
gh run watch "$RUN_ID" --exit-status
```

También se puede seleccionar **Billing migration MySQL 8 validation** en GitHub Actions → Run workflow y elegir la rama `codex/finish-oportuna-today`. No requiere secretos ni conexión a staging/producción. El job crea un contenedor temporal `mysql:8.0`, sin puertos, sin red y con datadir `tmpfs`; comparte solo el socket Unix con el runner, reconstruye el esquema y destruye contenedor/datos al terminar. Solo una ejecución concluida correctamente en Actions cuenta como validación MySQL 8; este workflow aún no se ejecutó desde GitHub.

Cuando Docker esté disponible, el siguiente procedimiento crea un contenedor sin puertos publicados, red ni volúmenes persistentes. La base vive en `tmpfs` y el único bind mount temporal es el socket Unix. Se debe ejecutar desde Bash en la raíz del repositorio:

```bash
set -euo pipefail
RUN_ID="$(date +%s)-$$"
CONTAINER="oportuna-billing-mysql8-${RUN_ID}"
ROOT="/tmp/${CONTAINER}"
SOCKET_DIR="${ROOT}/socket"
mkdir -m 700 "$ROOT"
mkdir "$SOCKET_DIR"
chmod 777 "$SOCKET_DIR"
cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  case "$ROOT" in /tmp/oportuna-billing-mysql8-*) rm -rf -- "$ROOT" ;; *) echo "Ruta temporal inesperada; no se elimina: $ROOT" >&2; return 1 ;; esac
}
trap cleanup EXIT INT TERM
docker run --detach --rm --name "$CONTAINER" --hostname "$CONTAINER" --network none \
  --tmpfs /var/lib/mysql:rw,noexec,nosuid,size=512m \
  --mount "type=bind,src=${SOCKET_DIR},dst=/socket" \
  --env MYSQL_ALLOW_EMPTY_PASSWORD=yes \
  --entrypoint bash mysql:8.0 -lc \
  'chown mysql:mysql /socket && exec docker-entrypoint.sh mysqld --skip-networking --mysqlx=0 --socket=/socket/mysql.sock --pid-file=/socket/mysqld.pid'
until docker exec "$CONTAINER" mysqladmin --protocol=SOCKET --socket=/socket/mysql.sock --user=root ping >/dev/null 2>&1; do sleep 1; done
BILLING_TEST_MYSQL_SOCKET="${SOCKET_DIR}/mysql.sock" \
BILLING_TEST_MYSQL_HOSTNAME="$CONTAINER" \
  npm run validate:billing-migration:local -- --mysql8-socket
```

La opción de socket confirma que la ruta esté bajo `/tmp/oportuna-billing-mysql8-<id>/socket`, que `@@hostname` coincida con el nombre único pasado y que el datadir sea `/var/lib/mysql/`. El contenedor descrito arriba es quien garantiza que ese datadir esté en `tmpfs` y que la red esté aislada. Si se interrumpe la ejecución, elimina únicamente el contenedor cuyo nombre guardaste en `CONTAINER` y su directorio temporal bajo `/tmp/oportuna-billing-mysql8-*`; no sustituyas las variables con un servidor compartido.

El script no carga `.env`, no lee ni usa `DB_*`/`STAGING_DB_*`, y no se conecta al servicio MySQL ya existente. Inicializa un servidor MySQL separado bajo un directorio temporal nuevo, enlazado solo por un socket Unix y con `--skip-networking`; no abre ningún puerto TCP. Verifica versión, `@@skip_networking`, datadir dentro del temporal y `DATABASE()` exactamente igual a `oportuna_billing_test` antes de aplicar migraciones. Si no puede demostrar esa identidad, se detiene antes del DDL de las migraciones. Al terminar, apaga únicamente el proceso creado por el script y elimina su directorio temporal.

En ese esquema vacío aplica en orden los 25 archivos ascendentes que existen en este checkout antes de 028 (001–025; omite expresamente `012_authentication.down.sql`). Los huecos 020/021 y 026/027 reflejan que este checkout no contiene las migraciones de Fase 5 026/027; estas no son necesarias para los prerrequisitos de 028. Para una reconstrucción combinada, incorpora esas migraciones antes de 028 y compara primero con el destino.

Antes de 028 inserta filas sintéticas en la base desechable para Vuela anual y una solicitud Brilla anual. Luego aplica 028 una vez y comprueba que los identificadores, modalidad y estado pendiente permanecen, y que están presentes las dos tablas de checkout y las columnas de prueba/período. El mismo ensayo inicia un trial con las funciones reales de estado de suscripción, verifica 30 días, `paid_until` nulo y ausencia de fila de tarjeta; al vencerlo sin pago confirmado, confirma el regreso a Crece y que la empresa siga presente.

El script crea `_local_migration_validation` solo dentro de esa base temporal. Guarda nombre y SHA-256 de 028 tras aplicarla; una segunda solicitud con el mismo hash se salta, y un hash distinto detiene la validación. Este guard solo prueba el comportamiento de la herramienta local: **no modifica el runner de producción/staging ni crea un ledger en sus bases**. Las migraciones del proyecto no tienen ledger/checksum persistente y el runner existente solo aplica el lote completo a una base vacía; los entornos existentes deben inspeccionarse explícitamente antes de cualquier SQL manual.

La migración 028 altera columnas y crea tablas, no elimina filas. No es idempotente por sí misma y no se debe repetir sobre un esquema que ya la contiene. Si la validación local falla a mitad, el proceso destruye únicamente su base/directory temporales; vuelve a iniciar con un servidor temporal limpio.

## Preparar Flow sandbox

El archivo `.env` está excluido de Git. Si todavía no existe, crea una copia local de la plantilla con `cp .env.example .env` y conserva cualquier `.env` que ya exista. Completa únicamente `FLOW_ENV=sandbox`, `FLOW_SANDBOX_API_KEY`, `FLOW_SANDBOX_SECRET_KEY` y `APP_PUBLIC_URL` usando credenciales sandbox y un origen HTTPS temporal de callback. Verifica `git check-ignore .env` antes de editarlo. Nunca pegues credenciales reales de producción en la plantilla, documentación o comandos registrados en el historial.

Esta máquina no tiene un ejecutable local de túnel HTTPS disponible y no se abrió ni creó ningún túnel. Cuando corresponda, instala/autoriza explícitamente una herramienta de túnel y ejecuta, por ejemplo, `cloudflared tunnel --url http://127.0.0.1:4000`; usa el HTTPS aleatorio que imprima como `APP_PUBLIC_URL` y pulsa `Ctrl+C` en esa misma terminal para cerrarlo. Un túnel público expone el backend local mientras está activo: úsalo solo con una base local desechable, sin credenciales de producción, y no lo ejecutes automáticamente desde scripts de prueba.

El backend rechaza `FLOW_ENV` distinto de `sandbox`, fija la API a `https://sandbox.flow.cl/api` y no acepta una URL API elegida por el navegador. Aun si alguien pegara por error una clave de producción en los campos de sandbox, la aplicación solo enviaría solicitudes a sandbox; Flow debería rechazarlas allí. No se hizo ninguna llamada con credenciales ni transacción real en esta validación.

## Pagos y Flow

`npm run test:billing`, `npm run test:flow-contract`, `npm run test:billing-return` y `npm run test:plan-catalog` usan respuestas simuladas/locales. El contrato Flow levanta un servidor falso enlazado solo a `127.0.0.1` y valida creación de pago, firma, consulta de estado, callback repetido, rechazos por importe/moneda, error de red, API sandbox forzada y que parámetros de retorno del navegador no activen el plan. `npm run test:ci` incluye esas pruebas. No llama a Flow ni abre túneles.

La cotización se consulta desde el SII en el backend y se guarda como snapshot en `company_checkout_quotes` (fecha/valor UF, precio UF, neto, IVA y total). Los cambios posteriores del flujo actualizan estado, identificadores de Flow y fecha de pago, no el importe de la cotización; el checkout solo toma `quoteId` y lee esos importes persistidos. El pago activa el plan únicamente después de `payment/getStatus` con orden, importe y CLP coincidentes. El trial dura 30 días, no requiere tarjeta y al vencer sin pago vuelve a Crece conservando los datos.

La suite no crea una transacción real de Flow. Para una prueba externa controlada se requieren credenciales **sandbox** (`FLOW_ENV=sandbox`, `FLOW_SANDBOX_API_KEY`, `FLOW_SANDBOX_SECRET_KEY`) y un `APP_PUBLIC_URL` HTTPS alcanzable que devuelva a la instancia de prueba. No usar claves de producción. El código no ofrece renovación automática indexada por UF; cada período pagado requiere cotización y aceptación explícitas.

La prueba unitaria puede consultar el endpoint público oficial del SII si se llama a `getDailyUf`; el validador de migración local no consulta SII, Flow ni servicios externos.
