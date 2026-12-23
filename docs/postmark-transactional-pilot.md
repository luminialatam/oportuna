# Piloto transaccional Postmark para Leasy

## Alcance

El piloto queda desactivado por defecto. Con `POSTMARK_ENABLED=true`, solo la verificación de cuenta y la recuperación de contraseña usan Postmark. Invitaciones, alertas y demás mensajes siguen usando SharkASP. En desarrollo, el modo simulado conserva su comportamiento. Ante un error o resultado incierto de Postmark no hay reintento automático ni envío alternativo por SMTP.

No se han creado cuentas, contratado planes, modificado DNS ni enviado mensajes reales. El ticket SharkASP 3765482 permanece abierto.

## Configuración privada

Preparar estas claves en el archivo privado del servidor, fuera de la raíz web. En SharkASP el arranque admite estas claves en el archivo privado existente. Mantener el valor desactivado hasta completar los pasos y autorizar la prueba.

| Variable | Valor previsto |
| --- | --- |
| POSTMARK_ENABLED | false inicialmente |
| POSTMARK_SERVER_TOKEN | Token del servidor transaccional de Postmark, obtenido desde su panel |
| POSTMARK_FROM | contacto@leasy.cl |
| POSTMARK_WEBHOOK_SECRET | Secreto aleatorio de al menos 32 caracteres, generado localmente |

No almacenar valores reales en Git, tickets, logs ni capturas. Generar el secreto del webhook en un gestor de secretos. El usuario HTTP Basic del webhook es `leasy` y la contraseña es ese secreto. Configurar `HttpAuth` en el panel o API de Postmark usando HTTPS. No incluir credenciales en URLs registradas o en logs del proxy.

## DNS para aprobación posterior

La consulta pública del 23 de diciembre mostró SPF existente en `leasy.cl` y DMARC `p=reject`. Se conservan. No se aplicó ningún cambio.

| Tipo | Nombre | Valor |
| --- | --- | --- |
| CNAME propuesto | pm-bounces.leasy.cl | pm.mtasv.net |
| TXT DKIM | Nombre exacto entregado por Postmark | Clave pública exacta entregada por Postmark |

El CNAME permite configurar el Return-Path alineado. El selector y la clave DKIM son únicos para el dominio agregado a la cuenta. Obtenerlos del panel gratuito y presentarlos para aprobación antes de editar DNS. No crear un segundo SPF en la raíz ni cambiar MX, SPF o DMARC existentes. Confirmar que el nombre propuesto siga libre antes de cualquier cambio autorizado.

## Activación y seguimiento

1. Crear o seleccionar una cuenta gratuita de Postmark, agregar `leasy.cl` y recoger los registros exactos del panel. La aprobación del alta y cualquier coste quedan fuera de este cambio.
2. Presentar los registros para aprobación. Solo después de autorizar DNS, verificar el dominio y el Return-Path en Postmark.
3. Aplicar la migración `030_transactional_mail_tracking.sql` por el flujo autorizado de base de datos. El código requiere esa tabla antes de enviar por Postmark.
4. Guardar los valores privados y configurar los webhooks Delivery y Bounce en el stream `outbound` hacia `https://leasy.cl/api/webhooks/postmark` con HTTP Basic. El endpoint exige HTTPS y autenticación con la configuración privada, incluso con los envíos desactivados. Las pruebas sintéticas de verificación sin identificador se aceptan sin guardar datos.
5. Tras completar la configuración, solicitar autorización específica para una prueba controlada. Activar el piloto mediante la configuración privada en el flujo de despliegue autorizado. Verificar recepción real en el buzón y el enlace correspondiente.
6. Si falla, desactivar el piloto y revisar la evidencia sin reenviar automáticamente.

Se guardan identificadores aleatorios, propósito, estado, fechas y código de rebote. No se guardan destinatarios, contenido, respuestas SMTP completas ni tokens. Los eventos duplicados o fuera de orden conservan las fechas registradas. La entrega de Postmark indica aceptación del servidor destinatario, no garantiza bandeja de entrada.

## Fuentes

- https://postmarkapp.com/developer/api/email-api
- https://postmarkapp.com/developer/webhooks/delivery-webhook
- https://postmarkapp.com/developer/webhooks/bounce-webhook
- https://postmarkapp.com/support/article/910-how-do-i-add-a-custom-return-path
