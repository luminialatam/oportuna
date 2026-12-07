import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SECRET_PATTERNS = [
  /\b(?:password|passwd|pwd|username|userName|user)\s*=\s*[^,\s;]+/gi,
  /\bcomputerName\s*=\s*[^,\s;]+/gi,
  /\bsite\s*=\s*[^,\s;]+/gi,
  /https?:\/\/[^\s'"<>]+/gi,
];

function redact(value, values) {
  let result = String(value ?? '');
  for (const item of [...new Set(values.filter((entry) => typeof entry === 'string' && entry.length > 0))]
    .sort((a, b) => b.length - a.length)) {
    result = result.split(item).join('[REDACTED]');
  }
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, '[REDACTED]');
  }
  return result
    .replace(/(?:[A-Z]:\\|\\\\)[^\r\n\t<>"']+/gi, '[PATH]')
    .replace(/(?:^|\s)(?:\.\.\\|\.\.\/|\.\\|\.\/)[^\r\n\t<>"']+/g, ' [PATH]')
    .replace(/(?:^|[\s('"])(\/(?:[^/\s,;]+\/)*[^/\s,;]*)/g, ' [PATH]')
    .replace(/\b(?:secrets\.json|web\.config|applicationHost\.config|appsettings(?:\.[\w-]+)?\.json|\.env(?:\.[\w.-]+)?|[^\s/\\]+\.(?:pem|key|p12|pfx|p7b))\b/gi, '[PRIVATE_FILE]');
}

export function sanitizeWebDeployDiagnostic({ plan, exitCode, redactions = [] }) {
  const raw = String(plan ?? '');
  const code = raw.match(/\b(ERROR_[A-Z0-9_]+|0x[0-9a-f]{8})\b/i)?.[1] ?? 'not-provided';
  const provider = raw.match(/\bproviderName\s*=\s*([^,\r\n)]+)/i)?.[1]
    ?? raw.match(/\bprovider\s+["']?([^"'\r\n:]+)["']?\s*:/i)?.[1]
    ?? 'not-provided';
  const detailLines = raw.split(/\r?\n/).filter((line) =>
    /\b(?:Error|Warning|Exception|Details?|HRESULT|status code|Total changes)\b|--->/i.test(line));
  const detail = detailLines.slice(0, 8).map((line) => redact(line, redactions)
    .replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean).join(' | ');
  return {
    exitCode: Number.isInteger(Number(exitCode)) ? Number(exitCode) : 'not-provided',
    code: redact(code, redactions).slice(0, 100),
    provider: redact(provider.trim(), redactions).replace(/[^\w .()/-]/g, '').trim().slice(0, 100) || 'not-provided',
    detail: detail.slice(0, 800) || 'No diagnostic detail returned.',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  try {
    const payload = JSON.parse(input);
    process.stdout.write(`${JSON.stringify(sanitizeWebDeployDiagnostic(payload))}\n`);
  } catch {
    process.stderr.write('Could not sanitize Web Deploy diagnostic input.\n');
    process.exitCode = 2;
  }
}

