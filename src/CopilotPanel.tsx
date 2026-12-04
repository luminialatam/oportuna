import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, ClipboardCheck, CornerDownLeft, LockKeyhole, PanelRightClose, Send, Sparkles } from 'lucide-react';
import './CopilotPanel.css';

type CopilotListing = { code: string; title: string; buyer: string; closing: string; description: string } | null;
type Message = { id: number; role: 'assistant' | 'user'; text: string; draft?: boolean };

const quickActions = ['Explicar requisitos', 'Por qué coincide', 'Resumir ficha', 'Preparar checklist'];

function replyFor(action: string, page: string, listing: CopilotListing, companyName: string) {
  const hasListing = Boolean(listing);
  if (action === 'Explicar requisitos') return hasListing
    ? `Puedo ayudarte a ordenar la revisión de «${listing!.title}». En esta demo solo está disponible la información visible de la ficha. Confirma cada requisito en las bases y anexos oficiales antes de preparar una oferta.`
    : 'Abre una ficha de licitación para revisar sus requisitos. En esta demo usaré solo los datos que ya aparecen en pantalla; las bases y anexos oficiales siguen siendo la fuente de confirmación.';
  if (action === 'Por qué coincide') return hasListing
    ? `Ficha: ${listing!.title}. Organismo: ${listing!.buyer || 'no informado'}. Este prototipo no consulta el motor de afinidad; te muestra el contexto visible para que puedas contrastarlo con las capacidades de ${companyName}.`
    : `Estás en «${page}». No hay una ficha abierta para comparar. Selecciona una oportunidad y podré resumir la información visible junto con el nombre de la empresa activa (${companyName}).`;
  if (action === 'Resumir ficha') return hasListing
    ? `Resumen de demostración: ${listing!.title}\nCódigo: ${listing!.code}\nOrganismo: ${listing!.buyer || 'No informado'}\nCierre: ${listing!.closing || 'Revisa la ficha'}\n${listing!.description ? `Descripción visible: ${listing!.description.slice(0, 360)}` : 'La descripción no está disponible en el contexto actual.'}`
    : 'Cuando abras una ficha, podré preparar un resumen breve con su código, organismo, fechas y descripción visible.';
  if (action === 'Preparar checklist') return hasListing
    ? `Checklist preliminar para ${listing!.code}:\n1. Revisar bases administrativas y técnicas vigentes.\n2. Confirmar admisibilidad, garantías y fechas.\n3. Verificar documentos y certificaciones requeridas.\n4. Comparar cantidades, especificaciones y presupuesto.\n5. Definir responsable y fecha interna de revisión.\n\nBorrador local: contrasta cada punto con los documentos oficiales antes de usarlo.`
    : 'Checklist de demostración:\n1. Abrir la ficha y revisar las bases.\n2. Confirmar admisibilidad y fechas.\n3. Identificar documentos y responsables.\n4. Registrar dudas antes de preparar la oferta.\n\nAbre una oportunidad para contextualizar estos pasos.';
  const normalized = action.toLocaleLowerCase('es');
  if (normalized.includes('guardar') || normalized.includes('cambiar')) return 'Puedo preparar el borrador aquí. Antes de guardar o cambiar cualquier dato, la app real debería pedirte confirmación explícita. Este prototipo no modifica información.';
  return `Puedo orientar sobre «${page}» y la información que está visible para ${companyName}. Prueba uno de los accesos rápidos para ver una respuesta de demostración. No consulto datos nuevos ni servicios externos.`;
}

export function CopilotPanel({ open, onClose, page, companyName, role, listing }: {
  open: boolean;
  onClose: () => void;
  page: string;
  companyName: string;
  role: string;
  listing: CopilotListing;
}) {
  const [messages, setMessages] = useState<Message[]>([{ id: 0, role: 'assistant', text: 'Hola. Puedo ayudarte con esta búsqueda o licitación.' }]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [confirmDraft, setConfirmDraft] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const canPrepare = role === 'admin' || role === 'collaborator';
  const contextLabel = listing ? `Ficha ${listing.code}` : page;

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', closeOnEscape);
    window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages, typing, confirmDraft]);

  if (!open) return null;

  const answer = (text: string, draft = false) => {
    setMessages((current) => [...current, { id: Date.now() + 1, role: 'assistant', text, draft }]);
    setTyping(false);
  };
  const ask = (text: string) => {
    const value = text.trim();
    if (!value || typing) return;
    setMessages((current) => [...current, { id: Date.now(), role: 'user', text: value }]);
    setInput('');
    setTyping(true);
    window.setTimeout(() => answer(replyFor(value, page, listing, companyName), value === 'Preparar checklist'), 420);
  };
  const submit = (event: FormEvent) => { event.preventDefault(); ask(input); };

  return <aside id="oportuna-copilot" className="copilot-panel" aria-label="Copiloto de Oportuna" aria-live="polite">
    <header className="copilot-header">
      <div className="copilot-identity"><span className="copilot-mark"><Sparkles size={17} /></span><div><strong>Copiloto</strong><small>Asistente interno de Oportuna</small></div></div>
      <button type="button" className="copilot-icon-button" aria-label="Cerrar copiloto" onClick={onClose}><PanelRightClose size={18} /></button>
    </header>
    <div className="copilot-context"><span className="copilot-context-dot" /> Contexto visible <span>·</span> {contextLabel}<span className="copilot-context-company">{companyName}</span></div>
    <div className="copilot-thread" ref={scrollRef}>
      <div className="copilot-local-note"><LockKeyhole size={13} /> Demo local · no consulta ni guarda datos</div>
      {messages.map((message) => <div key={message.id} className={`copilot-message-row ${message.role}`}>
        {message.role === 'assistant' && <span className="copilot-message-mark"><Sparkles size={13} /></span>}
        <div className={`copilot-bubble ${message.role}`}>{message.text.split('\n').map((line, index) => <span key={`${message.id}-${index}`}>{line || '\u00a0'}</span>)}
          {message.draft && <div className="copilot-draft-actions"><span><ClipboardCheck size={13} /> Borrador sugerido</span>{!canPrepare ? <small>Tu perfil tiene acceso de solo lectura.</small> : confirmDraft === message.id ? <div className="copilot-confirm"><span>¿Confirmas guardar este borrador?</span><button type="button" onClick={() => { setConfirmDraft(null); answer('Confirmación recibida. En este prototipo no se guarda ni cambia ningún dato.'); }}>Confirmar demo</button><button type="button" className="quiet" onClick={() => setConfirmDraft(null)}>Cancelar</button></div> : <button type="button" onClick={() => setConfirmDraft(message.id)}>Guardar en Oportuna <ChevronDown size={13} /></button>}</div>}
        </div>
      </div>)}
      {messages.length === 1 && <div className="copilot-quick-list"><span>¿Qué necesitas revisar?</span>{quickActions.map((action) => <button type="button" key={action} onClick={() => ask(action)} disabled={typing}>{action}<span>↗</span></button>)}</div>}
      {typing && <div className="copilot-message-row assistant"><span className="copilot-message-mark"><Sparkles size={13} /></span><div className="copilot-bubble typing"><i /><i /><i /><span>Preparando una respuesta…</span></div></div>}
    </div>
    <form className="copilot-compose" onSubmit={submit}>
      <div className="copilot-input-wrap"><input ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Pregunta sobre esta oportunidad…" aria-label="Mensaje para el copiloto" maxLength={500} /><button type="submit" aria-label="Enviar mensaje" disabled={!input.trim() || typing}><Send size={16} /></button></div>
      <p><CornerDownLeft size={12} /> Enter para enviar <span>Las respuestas son de demostración.</span></p>
    </form>
  </aside>;
}
