# Oportuna: production guardrails

## SharkASP / leasy.cl

- Hosting site: `luminiadev-001-site5`; app root: `/Liciapp`.
- `https://leasy.cl` is the canonical production origin. Keep `tailflow.pro` available as a secondary origin until its dependencies are checked and a redirect is verified.
- The Node startup file is `sharkasp-bootstrap.mjs`.
- Build with `npm run build:sharkasp`; the GitHub deployment start command is `node sharkasp-bootstrap.mjs`.
- SharkASP's GitHub deployment post-processing has been observed replacing the correct `web.config` with empty handlers and SPA rewrite rules. This produces HTTP 503 and sends API paths away from Node, even when the deployment history says “Éxito”.
- After every SharkASP deployment, inspect the live `/Liciapp/web.config`. It must contain the `httpPlatformHandler` mapping for `path="*"`, launch `sharkasp-bootstrap.mjs`, pass `%HTTP_PLATFORM_PORT%`, and contain no `rewrite` rules. If SharkASP rewrote it, restore the versioned root `web.config` / `deploy/sharkasp/web.config.production.template` in the hosting file manager.
- A successful build/copy is not a production health check. Before marking a deployment complete, verify externally that `/`, `/api/health`, and `/api/auth/email-mode` return HTTP 200, that health reports `mysql: true`, and that the root HTML references compiled hashed assets (never `/src/main.tsx`).
- Avoid another deployment while a SharkASP deployment is queued or compiling. Do not recycle the shared hosting pool as a routine recovery step.
- Do not send verification or recovery emails during deployment checks. SMTP connection probes are separate from message delivery and must not trigger a mail send.

## Execution and closure

- Follow the user's instructions through to a verified outcome. Take all authorized, relevant next steps without asking for routine decisions or leaving work for the user.
- Treat verification, deployment checks and follow-up of the requested outcome as part of the task. When a check fails, diagnose it, correct the cause where possible and verify again.
- Do not end with a generic “pending” item when an authorized action can resolve it. Keep track of open checks and complete them before reporting success.
- Avoid repeated changes or retries without new evidence. Preserve existing work, use the current main and distinguish test results from production results.
- If a genuine blocker remains, state exactly what was attempted, what is still unverified and the specific access or authorization needed. Never claim completion without evidence or promise background monitoring that has not been scheduled.
- Respect the scope of authorization, especially for production writes and external messages. A request to continue does not authorize unrelated actions.

## Admin account management

- Platform admins use `/usuarios` to list accounts and create client or platform-admin accounts.
- Never show password hashes or existing credentials in the UI or logs.
