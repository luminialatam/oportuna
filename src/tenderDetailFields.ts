export const OFFICIAL_MILESTONES = [
  ['Creación', ['FechaCreacion']],
  ['Publicación', ['FechaPublicacion']],
  ['Inicio del foro de preguntas', ['FechaInicio']],
  ['Cierre del foro de preguntas', ['FechaFinal', 'FechaFinalPreguntas']],
  ['Publicación de respuestas', ['FechaPubRespuestas', 'FechaPublicacionRespuestas']],
  ['Cierre de ofertas', ['FechaCierre']],
  ['Apertura técnica', ['FechaActoAperturaTecnica']],
  ['Apertura económica', ['FechaActoAperturaEconomica']],
  ['Adjudicación', ['FechaAdjudicacion']],
  ['Adjudicación estimada', ['FechaEstimadaAdjudicacion']],
  ['Evaluación', ['FechaTiempoEvaluacion']],
  ['Fecha de visita a terreno', ['FechaVisitaTerreno']],
  ['Entrega de soporte físico', ['FechaSoporteFisico']],
  ['Entrega de antecedentes', ['FechaEntregaAntecedentes']],
  ['Firma estimada del contrato', ['FechaEstimadaFirma']],
] as const;

export function officialMilestones(dates: Record<string, unknown> = {}, fallbackClose?: unknown) {
  return OFFICIAL_MILESTONES.map(([label, keys]) => ({
    label,
    key: keys[0],
    value: keys.map((key) => dates[key]).find((value) => value != null && value !== '') ?? (keys[0] === 'FechaCierre' ? fallbackClose ?? null : null),
  }));
}

export function officialBuyerFacts(buyer: Record<string, unknown> = {}) {
  const fields = [
    ['Organismo', ['NombreOrganismo']],
    ['Unidad de compra', ['NombreUnidad']],
    ['Responsable', ['NombreUsuario', 'NombreResponsable', 'Responsable', 'NombreContacto']],
    ['Cargo del responsable', ['CargoUsuario', 'CargoResponsable', 'CargoContacto']],
    ['Región', ['RegionUnidad', 'Region']],
    ['Comuna', ['ComunaUnidad', 'Comuna', 'NombreComuna']],
    ['Dirección', ['DireccionUnidad', 'Direccion']],
  ] as const;
  return fields.map(([label, keys]) => ({ label, value: keys.map((key) => buyer[key]).find((value) => typeof value === 'string' && value.trim()) ?? null }));
}

export function missingOfficialSections(listing: Record<string, any>) {
  const docs = ['Documentos', 'Archivos', 'Anexos', 'Adjuntos'].some((key) => Array.isArray(listing[key]) && listing[key].length);
  const status = listing._detailStatus ?? (listing._source === 'mercadopublico' ? 'completed' : null);
  const missingStatus = status === 'pending' || status === 'running'
    ? 'aún no cargado en la copia local (pendiente de carga)'
    : status === 'empty'
      ? 'no informado por Mercado Público'
      : status === 'failed'
        ? 'consulta a Mercado Público fallida'
        : status === 'completed'
          ? 'no disponible en la API de Mercado Público'
          : 'origen sin verificar';
  return [
    ...(!docs ? [`Bases y anexos: ${missingStatus}.`] : []),
    ...(!listing.CriteriosEvaluacion ? [`Criterios de evaluación: ${missingStatus}.`] : []),
    ...(!listing.Garantias ? [`Garantías: ${missingStatus}.`] : []),
  ];
}
