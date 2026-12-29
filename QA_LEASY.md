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


## Loop de calidad de datos · 29 de diciembre de 2026

### Diagnóstico y publicación

- Base `fb085e5` (PR #180). Se preservaron los cambios del checkout canónico mediante un clon aislado.
- [PR #181](https://github.com/luminialatam/oportuna/pull/181), commit `6815152`, merge `ea1002b043c19e864f21b10f1290fd2eb4c9abe6`.
- [CI y despliegue](https://github.com/luminialatam/oportuna/actions/runs/52511896023) aprobados, incluidos MySQL aislado, contrato IIS y smoke. Producción respondió `ok: true`, `mysql: true` en /api/health. Inicio y /api/auth/email-mode respondieron 200.
- [Inspección previa](https://github.com/luminialatam/oportuna/actions/runs/52512448010) y [piloto](https://github.com/luminialatam/oportuna/actions/runs/52512646005) registran los resultados agregados y las fichas verificadas.

### Causa y corrección

La cifra anterior de pendientes incluía fichas sin fila de enriquecimiento. En producción se encontraron 3.281 vigentes sin fila, 0 en cola, 0 en ejecución, 0 fallidas, 0 vencidas y 0 vacías actuales. La configuración versionada de SharkASP mantiene `ENRICHMENT_WORKER_ENABLED=false`, consistente con la cola vacía y las 0 solicitudes de enriquecimiento observadas. No se verificó independientemente el valor efectivo del proceso en el panel del hosting.

Se incorporó un diagnóstico por estado y un piloto manual persistente con límite de 10, una solicitud por código, protección ante reinicios y cuota existente. Se preserva el límite compartido y se evita que el worker general reintente fichas fallidas o interrumpidas del piloto. El guardado comprueba que no existan partidas previas. El piloto compara código, nombre, descripción y categoría con la respuesta oficial. No se habilitó el worker automático ni se modificaron secretos, pagos o permisos.

Archivos principales `server/src/controlledDataPilot.ts`, `server/src/listingEnrichment.ts`, `server/src/mercadoPublico.ts`, `server/src/index.ts`, `scripts/runLeasyControlledPilot.mjs`, workflow manual y pruebas unitarias y MySQL.

### Resultado del lote 5

| Código | Partidas oficiales e indexadas | Comparación |
| --- | ---: | --- |
| 1143-13-LP26 | 8 | Coincide |
| 1280-60-LE26 | 1 | Coincide |
| 1410-40-LE26 | 1 | Coincide |
| 1448821-26-B226 | 1 | Coincide |
| 1505-32-O126 | 1 | Coincide |
| 2011-19-O126 | 1 | Coincide |
| 2408-247-LE26 | 1 | Coincide |
| 2628-8-LE26 | 1 | Coincide |
| 2673-65-LP26 | 1 | Coincide |
| 2767-46-LP26 | 1 | Coincide |
| **Total** | **17** | **10 de 10** |

| Indicador | Antes | Después |
| --- | ---: | ---: |
| Vigentes | 3.281 | 3.281 |
| Sin detalle | 3.281 | 3.271 |
| Detalle actual con partidas | 0 | 10 |
| Cobertura con partidas | 0 % | 0,30 % |
| Solicitudes totales del día | 8 | 18 |
| Solicitudes de enriquecimiento | 0 | 10 |
| Saldo de enriquecimiento | 8.000 | 7.990 |

No hubo reintentos ni errores en el lote. La cuota total es un contador compartido del día. La búsqueda de solo lectura «Distribución de agua» devolvió 2 resultados y encontró 1143-13-LP26 en la primera página. La función de puntuación de catálogo, con un producto sintético tomado de la partida oficial, pasó a 90 en los 10 casos. Tres tenían puntuación previa de 48, 48 y 75, y siete no tenían coincidencia previa. Esta prueba no mide el ranking de una empresa real.

### QA autenticado y límites

En la sesión disponible se abrió Licitaciones y se observó el aviso de índice parcial tras buscar maquinaria. Se navegaron Oportunidades, Seguimiento, Analítica de Mercado, Mi Empresa, Catálogo, Calendario, Alertas y Agentes IA. Oportunidades y Seguimiento alcanzaron sus estados visibles sin error observado. En varios módulos quedaron indicadores de carga en algunas capturas de estado, por lo que no se acredita la carga completa de todos sus datos. El acceso al navegador se interrumpió durante la comprobación posterior al lote. La búsqueda posterior se verificó mediante el motor de búsqueda de producción en modo de solo lectura.

Quedan 3.271 vigentes sin detalle en el corte observado. Cualquier ampliación del lote o habilitación del worker requiere definir una política de cuota y operación. No se ejecutó enriquecimiento masivo ni se enviaron correos.

## Piloto v2 y reanudación · 29 de diciembre de 2026

- [PR #183](https://github.com/luminialatam/oportuna/pull/183) añadió un lote manual e inmutable de hasta 25 fichas. [Despliegue](https://github.com/luminialatam/oportuna/actions/runs/52554100519) aprobado.
- [Primer intento v2](https://github.com/luminialatam/oportuna/actions/runs/52554629605) guardó 7 fichas y 50 partidas antes de recibir HTTP 500. El cierre dejó 18 slots NOT_EXECUTED. No se repitieron solicitudes oficiales.
- [PR #184](https://github.com/luminialatam/oportuna/pull/184) añadió reanudación transaccional exclusiva de slots no ejecutados. [Despliegue](https://github.com/luminialatam/oportuna/actions/runs/52555811304) aprobado con prueba MySQL aislada.
- [Reanudación](https://github.com/luminialatam/oportuna/actions/runs/52556415998) completó 17 fichas adicionales. Una dejó de ser elegible (NO_LONGER_ELIGIBLE). Una respuesta HTTP se perdió, pero se comprobó el resultado persistido sin repetir la consulta.
- Resultado v2: 24 fichas y 106 partidas verificadas, 24 consultas oficiales. El workflow marcó failure porque contaba la omisión legítima como error. Se ajustó el criterio para aceptar únicamente esa omisión; los demás fallos siguen siendo errores.
- Corte final del diagnóstico: 3.316 vigentes, 3.291 sin fila de detalle y 25 con partidas actuales. El universo cambia con las sincronizaciones y vencimientos. Cuota compartida: 51 consultas totales, 34 de enriquecimiento al cierre.
- El worker automático permanece desactivado. No se amplió el lote de 25 slots.
