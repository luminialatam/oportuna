import { Building2, CalendarDays, MapPin } from 'lucide-react';

/** Local-only visual sample. It is never rendered in production and performs no API calls. */
export default function OpportunityCardsPreview() {
  return <main className="opportunity-cards-preview">
    <div className="opportunity-cards-preview-notice"><b>Vista previa local · datos de ejemplo</b><span>Esta tarjeta no representa una licitación real. Sus acciones están desactivadas y no se conecta con tu cuenta.</span></div>
    <header className="opportunity-page-header">
      <div className="opportunity-heading-copy"><p className="opportunity-eyebrow">Explorar</p><h1>Oportunidades</h1><p>Ejemplo visual del nuevo formato de tarjetas.</p></div>
      <span className="opportunity-cards-preview-company"><Building2 size={15}/> Empresa de demostración</span>
    </header>
    <section className="opportunity-card-grid" aria-label="Tarjeta de muestra">
      <article className="opportunity-card">
        <header className="opportunity-card-header">
          <div className="opportunity-card-copy">
            <div className="opportunity-card-topline"><span className="opportunity-card-modality">Modalidad de ejemplo</span><span className="opportunity-card-code">DEMO-001</span></div>
            <h2>Suministro de equipamiento para servicios de alimentación</h2>
            <p className="opportunity-card-buyer">Organismo comprador de ejemplo</p>
            <p className="opportunity-card-location"><MapPin size={13} aria-hidden="true"/> Región de demostración</p>
          </div>
          <div className="opportunity-card-badges"><span className="opportunity-match-badge level-high">86 pts · Alta</span></div>
        </header>
        <div className="opportunity-card-lower">
          <section className="opportunity-reason"><div className="opportunity-card-section-label">Evidencia de coincidencia</div><p><b>Producto de ejemplo · descripción:</b> “Fragmento ilustrativo del requerimiento relacionado con el catálogo”</p></section>
          <dl className="opportunity-facts"><div><dt><CalendarDays size={12} aria-hidden="true"/> Cierre</dt><dd>Fecha de ejemplo</dd></div><div><dt>Presupuesto</dt><dd>Monto no informado</dd></div></dl>
        </div>
        <details className="opportunity-card-analysis"><summary><span>Ver análisis completo</span><span>Ejemplo</span></summary><div className="opportunity-match-explanation"><p>Esta área muestra más evidencia cuando la ficha real contiene esos datos.</p></div></details>
        <div className="opportunity-card-actions"><button type="button" disabled>Guardar</button><button type="button" className="opportunity-primary-action" disabled>Ver ficha</button></div>
      </article>
    </section>
  </main>;
}
