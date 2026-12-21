# Checkout Flow Sandbox

Este flujo sirve para validar cotizaciones, redirección y confirmaciones en un entorno aislado. No cobra dinero real ni modifica `company_subscriptions`. El pago confirmado queda registrado como resultado de prueba en `flow_sandbox_checkouts`.

## Preparación de QA

1. Usar una instancia de desarrollo o un despliegue staging con `APP_ENV=staging` y `OPORTUNA_DEPLOYMENT_PROFILE=isolated-staging`. Confirmar que la base y el archivo privado pertenecen exclusivamente a QA.
2. Revisar el esquema de QA y aplicar manualmente `030_flow_sandbox_checkouts.sql` a esa base. La migración requiere `companies` y `app_users` existentes. No ejecutar migraciones antiguas sin revisar sus instrucciones de selección de base.
3. En el archivo privado de QA configurar `FLOW_SANDBOX_API_KEY` y `FLOW_SANDBOX_SECRET_KEY` con credenciales emitidas por Flow Sandbox. Agregar `FLOW_SANDBOX_PUBLIC_URL` con el origen HTTPS público de QA y `FLOW_SANDBOX_ENABLED` con el valor textual `true`. El origen debe recibir las notificaciones de Flow.
4. Reiniciar solo la instancia QA. En Plan y suscripción, entrar como administrador de empresa, cotizar Escala o Pro y continuar a Flow Sandbox. Usar los medios de prueba publicados por Flow.
5. Verificar que la confirmación aparece como pago de prueba confirmado. La confirmación consulta el estado a Flow y coteja orden, moneda, monto y token. La suscripción real debe conservarse.

La UF se consulta por fecha de Chile en la API de mindicador.cl. Si falta el valor del día, la cotización falla sin usar valores anteriores. La cotización vence a los 15 minutos y conserva el precio y la fecha utilizados.

## Límites

La funcionalidad está bloqueada cuando `APP_ENV=production`, incluso con credenciales. Las credenciales de producción permanecen sin cargar. La activación de suscripciones reales, renovaciones y conciliación de cobros reales requieren una integración de producción independiente y autorización antes de habilitarlas.
