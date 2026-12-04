function csvCell(value: unknown) {
  let text = value == null ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

const analyticsCsvHeaders = ['Código','Oportunidad','Organismo comprador','Región','Modalidad (código o fuente)','Estado oficial','Publicación','Cierre','Monto estimado','Moneda','Partidas indexadas'];

export function formatAnalyticsCsvRows(rows: any[], includeBom = false) {
  const lines = rows.map((row: any) => [row.codigo_externo,row.nombre,row.organismo,row.region,row.modality,row.codigo_estado,row.fecha_publicacion,row.fecha_cierre,row.monto_estimado,row.moneda,row.items]);
  const content = [ ...(includeBom ? [analyticsCsvHeaders] : []), ...lines ].map(line => line.map(csvCell).join(';')).join('\r\n');
  return `${includeBom ? '\uFEFF' : ''}${content}${content ? '\r\n' : ''}`;
}
