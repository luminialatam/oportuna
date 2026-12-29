# QA de estabilidad de Leasy

## Alcance y base

Trabajo aislado desde `main` en `21c4f8df544d2a10c2a6ce80b67653e0f07e1097` (PR #177). El checkout canónico tenía cambios locales previos y se conservó intacto. La rama de trabajo es `codex/leasy-stability-loop`.

- PR [#178](https://github.com/luminialatam/oportuna/pull/178).
- Commit de implementación `5e7b08a`.
- [CI y despliegues de main](https://github.com/luminialatam/oportuna/actions/workflows/ci.yml?query=branch%3Amain).

## Incidencias y correcciones

| Problema y causa | Corrección | Evidencia |
| --- | --- | --- |
| Seguimiento abría `/buscar`, fuera de la app | Navegación mediante el router de la app | Clic local en «Encontrar oportunidades» llegó a `/app/buscar` |
| Descarta­das limitadas a 200 y total calculado con las filas de la página | Conteo independiente, orden estable y páginas de 50 | Prueba MySQL temporal con 125 registros, tres páginas y aislamiento entre empresas |
| Buscador sin metadatos de páginas | Total y páginas calculados en el servidor | Prueba de paginación y tipos |
| Errores HTML, 502 y esperas indefinidas | Lectura JSON común, tiempo máximo, cancelación y mensajes recuperables | Pruebas de respuestas inválidas, 502, 401, red y timeout |
| Escrituras repetidas al refrescar recomendaciones | Solo se escriben estados semanales pendientes | Pruebas de asignación semanal y revisión de la transacción |
| Consulta previa de búsqueda sin uso | Eliminada la consulta adicional | Revisión del flujo SQL |
| Filtros estrechos en móvil | Campos apilados y etiquetas visibles | Revisión visual local a 390 px, ancho del documento 390 px |
| Ruta pública de autor ausente en la prueba de rutas | Página de autor enlazada a una publicación existente | `test:public-routes` aprobado |

Archivos principales en `src/`, `server/src/`, `server/test/`, `Leasy.cl/dist/autores/` y el flujo de CI. El selector existente distingue licitación pública, privada y Compra Ágil. La cobertura visible se calcula a partir de las oportunidades vigentes y sus detalles indexados.

## Validación local

- Node 22.24.0, compilación completa, typecheck de servidor y cliente y `git diff --check` aprobados.
- `test:leasy-stability` aprobado.
- Prueba MySQL de descartadas ejecutada sobre un esquema local nuevo y eliminado al terminar. Solo se usaron tablas temporales.
- Las pruebas deterministas enumeradas en el flujo de CI se ejecutaron localmente. En este entorno el lanzador `tsx` no pudo abrir su socket IPC. Las pruebas afectadas se ejecutaron con `node --import tsx` y aprobaron.
- `npm run test:ci` completo quedó bloqueado por una aserción preexistente de `test:public-comparison-safety` sobre contenido estático de páginas públicas. Esa prueba no forma parte del bucle determinista del workflow actual. Requiere revisar la política de datos de las páginas públicas por separado.
- Revisión de navegador con respuestas sintéticas aisladas. Se comprobaron navegación de Seguimiento, búsqueda, resumen, oportunidades, analítica, empresa, precios base, calendario, agentes y planes. Se revisó el diseño de Seguimiento a 1280 px y búsqueda a 390 px. Las respuestas sintéticas no acreditan funcionamiento con datos reales.
- Las capturas de revisión se visualizaron durante la sesión. No se pudieron guardar como archivos desde el navegador conectado.

## Producción y pendientes

- La comprobación pública de `https://leasy.cl/api/health` devolvió `ok: true` y `mysql: true` antes del cambio.
- La sesión disponible de Leasy estaba pendiente de verificación de correo. No se enviaron correos de prueba.
- Los enlaces proporcionados de phpMyAdmin redirigieron al inicio de sesión. Queda pendiente obtener el conteo actual de detalles faltantes en la base productiva. No se ejecutaron consultas de escritura ni migraciones en producción.
- Pendiente verificar módulos privados con una sesión válida, resultado real de búsqueda y estado de datos después del despliegue.
- Reversión prevista mediante revertir el cambio de aplicación por el flujo de CI habitual. No se incluyen cambios de esquema.

## Seguimiento del despliegue

El PR #178 se integró como `5a5e97eb54f17bab614f9fdf71f8b02de1024994`. [Ejecución de producción](https://github.com/luminialatam/oportuna/actions/runs/52440177741) aprobó despliegue, smoke y diagnóstico protegido. La comprobación pública devolvió `ok: true`, `mysql: true`; las rutas y los dos assets de la app cargaron correctamente.

El diagnóstico protegido incorpora ahora el agregado de cobertura para medir pendientes sin acceso interactivo a MySQL. El resultado queda disponible en el registro del paso «Check protected read-only diagnostic» de la ejecución de producción.

## Cobertura verificada en producción

- PR [#179](https://github.com/luminialatam/oportuna/pull/179), commit `10ab0cd`, integrado como `e660a5369c8474c4f26cedb648360a5bded0c948`.
- [Despliegue y diagnóstico](https://github.com/luminialatam/oportuna/actions/runs/52441417195) aprobados. El diagnóstico autenticado respondió HTTP 200 con estado `checked`.
- Oportunidades vigentes 3.283. Detalles actuales 0. Detalles faltantes 3.283. Pendientes 3.283. Fallidos 0. Con partidas actuales 0.
- Se consideran vigentes las licitaciones en estado 5 cuyo cierre es nulo o no ha vencido. Un detalle actual tiene estado completed o empty y actualización dentro de 30 días. Estas cifras describen el índice en el momento de la consulta.
- `/api/health` devolvió `ok: true`, `apiConfigured: true` y `mysql: true`. No se ejecutó enriquecimiento ni se modificaron datos.
