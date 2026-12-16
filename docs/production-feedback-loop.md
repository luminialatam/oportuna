# Ciclo de estabilidad de Leasy

El workflow **Leasy production probe** comprueba cada seis horas los contratos públicos de salud, modo de correo y shell de la app. También se puede ejecutar manualmente desde Actions. Registra estado HTTP, duración y clasificación sin guardar cuerpos ni credenciales.

Para ejecutarlo localmente con Node 22:

    node scripts/leasyProductionProbe.mjs
    node server/test/leasyProductionProbe.unit.mjs

Ante un fallo, revisar la ejecución y comparar hora y duración con los logs de IIS/Node y MySQL del hosting. Una respuesta HTML en la API puede indicar una regla de reescritura o una respuesta del hosting. Revisar el web.config efectivo antes de decidir la corrección. Tras corregir mediante el flujo habitual, repetir la sonda y verificar la pantalla afectada con una sesión autorizada.

La sonda no valida sesiones, consultas de oportunidades ni el envío de correos. Tampoco modifica producción ni reinicia procesos.
