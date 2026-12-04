# Integración local del dominio Leasy

## Rutas de la aplicación

- `/` y páginas públicas: archivos de `Leasy.cl/dist/`.
- `/app` y `/app/*`: aplicación Vite/React compilada en `dist/app/`; React Router usa `basename="/app"` para que los enlaces internos y los refresh mantengan el prefijo.
- `/api/*`: API Node existente; Vite reenvía estas solicitudes a `127.0.0.1:4001` durante desarrollo.
- Las cookies de sesión y CSRF mantienen `Path=/`, `SameSite=Lax` y `Secure` fuera de desarrollo, por lo que son compartidas por el sitio y la app bajo `leasy.cl`.

El build ensambla el sitio en la raíz de `dist/` y la app en `dist/app/`. Express sirve los archivos públicos, permite que `/app/*` recargue `dist/app/index.html` y mantiene `/api/*` en Node. El `web.config` versionado existente conserva `httpPlatformHandler` y no introduce reglas SPA de IIS que intercepten la API.

## Enlaces y catálogo

El sitio público conecta acceso y creación de cuenta con `/app/login`, las altas con `/app/login?intent=register`, planes con `/planes/` y solicitudes de demo con el correo público `contacto@leasy.cl`. Los CTA de planes agregan el identificador de catálogo y `intent=register`. El JSON público se genera desde `shared/planCatalog.json`; la app y el backend usan esa misma fuente.

## Flow por entorno

La app y el API comparten el origen público. `APP_PUBLIC_URL` es solo el origen, sin ruta; Flow retorna a `/app/suscripcion` y notifica en `/api/billing/flow/payment-confirmation` o `/api/billing/flow/card-confirmation`. Los entornos Sandbox y producción deben tener configuración y secretos separados. QA utiliza `FLOW_ENV=sandbox` y solo credenciales Sandbox; ninguna variable ni credencial de producción se modifica en este cambio.

## Configuración de hosting observada

La solicitud de solo lectura a `https://leasy.cl/` devolvió el shell compilado de Oportuna, `/app` devolvió el mismo shell y `/api/health` respondió 200 con MySQL disponible. El paquete `.openai/hosting.json` de `Leasy.cl` solo indica una vista previa estática en `dist/`; no es una regla de proxy para producción. Las instrucciones del checkout identifican la aplicación Node bajo IIS/httpPlatformHandler en SharkASP. No se modificó configuración remota ni se desplegó.

Antes de publicar la integración, el dominio raíz debe seguir dirigido al proceso Node existente con el `dist/` combinado de este build. Esto se puede verificar después del despliegue validando `/`, `/app/suscripcion`, `/api/health` y el `web.config` real; esta verificación remota queda pendiente porque este trabajo no despliega.
