# Leasy.cl — sitio público

Este es el paquete estático del sitio comercial de Leasy. `dist/` contiene la raíz pública. En el build canónico de Oportuna, esos archivos se ensamblan en la raíz de salida compartida, mientras Vite compila la aplicación en `dist/app/`; la API sigue en `/api`. Los enlaces a la app son del mismo origen (`/app/login`). `.openai/hosting.json` sigue describiendo este paquete estático de vista previa; la producción unificada requiere el hosting Node/IIS documentado en `docs/leasy-domain-integration.md`.

## Vista local

Desde la carpeta del repositorio:

```bash
python3 -m http.server 8080 -d Leasy.cl/dist
```

Abre `http://localhost:8080`. Si el puerto está ocupado, elige otro puerto libre. La carpeta no define un sistema de build ni pruebas npm; se valida como sitio estático en navegador y con los checks descritos en `INTEGRACION.md`.

## Catálogo visible

El catálogo de Crece, Escala y Pro se define una sola vez en `dist/leasy-global.js` y se presenta tanto en el inicio como en `/planes/`. Los nombres y valores deben mantenerse alineados con el backend antes de habilitar contratación.

## Asistente de demostración

El asistente público vive en `dist/leasy-chat.js` y `dist/leasy-chat.css`; el script común `dist/leasy-global.js` lo carga en las páginas del sitio. Las respuestas son locales y se basan en el contenido público; no usa API, modelo, almacenamiento, formulario ni envío de correo. El acceso y la solicitud de demo quedan siempre a elección de la persona.

## Publicación

Este cambio solo prepara el paquete local. No publica el sitio, no modifica DNS, no configura Flow y no activa pagos.
