export const QA_NGROK_ORIGIN = 'https://roaming-hazily-conjuror.ngrok-free.dev';

export function qaServerEnvironment(source = process.env) {
  const origins = new Set(
    (source.CLIENT_ORIGIN || 'http://127.0.0.1:5180')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  origins.add(QA_NGROK_ORIGIN);

  return {
    ...source,
    CLIENT_ORIGIN: [...origins].join(','),
  };
}
