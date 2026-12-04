# Integración Leasy.cl, app y pagos (implementación local)

`https://leasy.cl/` es el sitio público y `https://leasy.cl/app` es la aplicación interna. Ambas superficies comparten host, origen, sesión y prefijo `/api`; el router de la app usa `/app` como base y el servidor conserva la raíz pública para el sitio.

## Catálogo único

La fuente del catálogo es `shared/planCatalog.json`. Define Crece gratis, Escala por 1,2 UF + IVA al mes y Pro por 1,9 UF + IVA al mes, además de las descripciones, beneficios, límites y 30 días de prueba. El backend y la interfaz privada leen esa fuente. El sitio público estático utiliza `Leasy.cl/dist/plan-catalog.json`, generado únicamente desde la fuente común con `npm run sync:public-plan-catalog`; el generador solo escribe ese JSON y no recompila ni reemplaza el resto del sitio descargado.

Los planes que ya existen en `company_subscriptions` no se renombran ni cambian automáticamente: Vuela se mapea a Escala y Brilla a Pro solo como referencia futura. Se conservan identificador, modalidad, límites y condiciones existentes. Para migrar un cliente se requiere una decisión y aceptación explícitas. La migración 028 agrega los identificadores nuevos manteniendo los antiguos.

La numeración 026 y 027 está reservada para las migraciones de resultados de oportunidades (`026_company_opportunity_results.sql`) y marca de plataforma (`027_platform_brand_settings.sql`) de la línea de Fase 5. El historial operativo previo indica que ambas se aplicaron en producción; esta rama no abre una conexión para comprobarlo. La migración de pagos es 028 para evitar reutilizar esos números.

Los CTA de cada plan llevan `plan` e `intent=register` a `/app/login`; “Iniciar sesión” usa `/app/login`, “Crear cuenta” usa `/app/login?intent=register`, y “Solicitar demo” abre el contacto público. La app conserva el plan al registrarse o ingresar; una cuenta primero completa la verificación de correo y asocia/activa una empresa. Solo el administrador de esa empresa puede iniciar la prueba, cotizar, registrar un medio o iniciar el checkout. El parámetro del enlace no concede derechos ni define el importe: servidor y sesión validan cada operación. La verificación y recuperación usan `/app`; el retorno de pago usa `/app/suscripcion`; las notificaciones de Flow permanecen bajo `/api/billing/flow/...`.

## Prueba y vencimiento

Escala y Pro ofrecen una prueba de 30 días sin pedir tarjeta al inicio. Antes del vencimiento la app invita a registrar una tarjeta mediante la pantalla alojada de Flow. Leasy no almacena PAN ni CVV. Registrar una tarjeta no autoriza por sí solo un cargo automático. En los últimos siete días se habilita una cotización de pago; la persona revisa los importes y confirma cada pago en Flow.

Si no hay pago confirmado al vencer la prueba o un período pagado, la empresa pasa a Crece al volver a consultar su suscripción o al intentar una función limitada. Se conservan perfil, equipo, oportunidades y borradores. No se programa un cargo automático. Un pago confirmado compra un mes y queda registrado con una fecha de término; para el siguiente mes se debe volver a cotizar y aceptar el importe actualizado.

## UF, IVA y checkout

La API obtiene el valor diario de UF desde el SII en el servidor; el cliente no puede enviar precios, impuestos ni valores UF. La cotización presenta valor y fecha UF, neto redondeado a peso, IVA y total. La tasa usada es 19%; el SII publica esa tasa para el IVA general.

El checkout crea una orden puntual en Flow. El retorno del navegador no activa una suscripción: el backend consulta `payment/getStatus`, verifica token, orden de comercio, orden Flow, moneda e importe, y solo entonces activa el mes. La orden queda vinculada a empresa, usuario y cotización; el callback repetido es idempotente.

La configuración de producción y Sandbox se mantiene separada en los entornos del servidor. Sandbox usa `FLOW_ENV=sandbox` y solo credenciales Sandbox; producción requiere un proceso de habilitación separado y credenciales live guardadas únicamente en su almacén de secretos. `APP_PUBLIC_URL` es el origen HTTPS `https://leasy.cl`: el retorno del checkout agrega `/app/suscripcion` y los callbacks de servidor conservan `/api/billing/flow/...`. En desarrollo local se usa un origen HTTPS de túnel temporal, nunca credenciales live.

No se ejecutó una transacción sandbox desde este checkout: se requiere una cuenta Flow sandbox configurada y una URL HTTPS de retorno alcanzable. Los tests con adaptadores locales verifican firma, cálculos, errores e idempotencia, pero no sustituyen la validación sandbox del comercio.

## Renovación expresada en UF: limitación comprobada

La API oficial de Flow define `amount` en CLP para el plan recurrente. La edición de un plan que ya tiene clientes suscritos solo permite cambiar `trial_period_days`. `subscription/changePlan` recibe `newPlanId` y fecha, pero no un importe variable para la siguiente renovación. No encontramos soporte documentado para que una renovación conserve una tarifa expresada en UF y convierta su importe a CLP nuevo cada período.

Alternativas que requieren decisión comercial antes de vender renovación automática:

1. **Checkout puntual mensual cotizado en UF** (implementado aquí): cada importe refleja la UF diaria; la persona revisa y acepta cada pago. Es la alternativa compatible con el alcance y no renueva automáticamente.
2. **Suscripción Flow a monto fijo en CLP**: simplifica la automatización, pero deja de cumplir el precio indexado en UF; no debe publicarse como “1,2/1,9 UF” con reajuste automático.
3. **Orquestación propia de cargos por período** usando tarjeta registrada y cargos únicos Flow: podría consultar UF cada período, pero necesita confirmación escrita de Flow, mandato/consentimiento, avisos, cancelación, reintentos, conciliación, estados de mora e idempotencia. No está implementada y no se activa por registrar tarjeta.
4. **Cambiar planes Flow preconfigurados para cada período**: no está confirmado que resuelva el precio variable y la fecha/ciclo de cobro; requiere prueba sandbox formal y validación de Flow antes de usarlo.

Fuentes oficiales revisadas: [SII: UF diaria 2026](https://www.sii.cl/valores_y_fechas/uf/uf2026.htm), [SII: tasa general IVA 19%](https://www.sii.cl/preguntas_frecuentes/impuestos_mensuales/001_130_0572.htm), [Flow: API de suscripciones y planes](https://developers.flow.cl/api), [Flow: integración de suscripciones](https://developers.flow.cl/en/docs/suscripciones/integration-flow), [Flow: generación de pago](https://developers.flow.cl/docs/quick-start).

## Revisión antes de habilitar una publicación futura

- Aplicar `server/migrations/028_uf_checkout_trials.sql` una sola vez, después de las migraciones 026 y 027 cuando formen parte del esquema destino, y siempre tras inspeccionar el esquema real. Esta fase no aplica migraciones ni confirma el estado remoto.
- Configurar únicamente las credenciales sandbox en el entorno de prueba; configurar `APP_PUBLIC_URL` al host de la app con HTTPS válido y rutas callback alcanzables.
- Ejecutar una tarjeta sandbox de registro y un pago sandbox controlado de punta a punta; revisar que no se genere ningún cargo fuera de sandbox.
- Confirmar términos comerciales, fecha de inicio del pago, devolución, factura/boleta, tratamiento de IVA, autorización de tarjeta y política de paso a Crece.
- Elegir y probar una política para las renovaciones si se quiere ofrecer cobro automático.
- Generar el JSON público y copiar solamente ese catálogo y el JS actualizado al flujo independiente del sitio; este trabajo no publica cambios ni modifica DNS.
