import React, { Children, isValidElement, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type ChangeEventHandler, type KeyboardEvent, type MouseEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'children'> & {
  children?: ReactNode;
  onChange?: ChangeEventHandler<HTMLSelectElement>;
};
type Option = { value: string; label: ReactNode; searchLabel: string; disabled: boolean; key: string };

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

function readOptions(children: ReactNode): Option[] {
  const options: Option[] = [];
  const visit = (nodes: ReactNode) => Children.toArray(nodes).forEach((node) => {
    if (!isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(node)) return;
    if (node.type === 'optgroup') visit(node.props.children);
    else if (node.type === 'option') {
      const label = node.props.children;
      options.push({ value: String(node.props.value ?? textOf(label)), label, searchLabel: textOf(label), disabled: Boolean(node.props.disabled), key: node.key ?? String(options.length) });
    }
  });
  visit(children);
  return options;
}

export function DropdownSelect({ children, value, defaultValue, onChange, onClick: selectOnClick, onKeyDown: selectOnKeyDown, className = '', disabled, required, name, id, title, ...ariaProps }: Props) {
  void React;
  const options = useMemo(() => readOptions(children), [children]);
  const [uncontrolledValue, setUncontrolledValue] = useState(String(defaultValue ?? options[0]?.value ?? ''));
  const selectedValue = String(value ?? uncontrolledValue);
  const selected = options.find((option) => option.value === selectedValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, options.findIndex((option) => option.value === selectedValue)));
  const [position, setPosition] = useState<{ top: number; left: number; width: number; above: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => buttonRef.current?.focus());
  };
  const updatePosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const panelHeight = Math.min(320, Math.max(44, options.length * 40 + 12));
    const above = window.innerHeight - rect.bottom < panelHeight && rect.top > panelHeight;
    const width = Math.min(rect.width, window.innerWidth - 16);
    setPosition({ top: above ? rect.top : rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), width, above });
  };
  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (event: PointerEvent) => {
      if (!buttonRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) close();
    };
    const onViewportChange = () => updatePosition();
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, options.length]);

  const choose = (option: Option) => {
    if (option.disabled) return;
    if (value === undefined) setUncontrolledValue(option.value);
    const nativeTarget = { value: option.value, name: name ?? '', id: id ?? '' } as HTMLSelectElement;
    onChange?.({ target: nativeTarget, currentTarget: nativeTarget } as Parameters<NonNullable<Props['onChange']>>[0]);
    close();
  };
  const moveActive = (direction: 1 | -1) => {
    let next = activeIndex;
    for (let tries = 0; tries < options.length; tries += 1) {
      next = (next + direction + options.length) % options.length;
      if (!options[next]?.disabled) break;
    }
    setActiveIndex(next);
    panelRef.current?.querySelector<HTMLElement>(`[data-option-index="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    selectOnKeyDown?.(event as unknown as KeyboardEvent<HTMLSelectElement>);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setOpen(true); setActiveIndex(Math.max(0, options.findIndex((option) => option.value === selectedValue))); }
      else moveActive(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (options[activeIndex]) choose(options[activeIndex]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault(); close(true);
    } else if (event.key === 'Tab' && open) {
      close();
    } else if (event.key === 'Home' && open) { event.preventDefault(); setActiveIndex(0); }
    else if (event.key === 'End' && open) { event.preventDefault(); setActiveIndex(Math.max(0, options.length - 1)); }
  };

  return <>
    <button
      ref={buttonRef}
      type="button"
      id={id}
      title={title}
      disabled={disabled}
      className={`leasy-dropdown-trigger ${className}`}
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && options[activeIndex] ? `${listId}-option-${activeIndex}` : undefined}
      aria-required={required || undefined}
      onClick={(event: MouseEvent<HTMLButtonElement>) => { selectOnClick?.(event as unknown as MouseEvent<HTMLSelectElement>); if (!disabled) { if (!open) setActiveIndex(Math.max(0, options.findIndex((option) => option.value === selectedValue))); setOpen(!open); } }}
      onKeyDown={handleKeyDown}
      {...(ariaProps as unknown as ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      <span className="leasy-dropdown-value">{selected?.label ?? <span className="leasy-dropdown-placeholder">Seleccionar…</span>}</span>
      <ChevronDown aria-hidden="true" size={16} className={`leasy-dropdown-chevron ${open ? 'is-open' : ''}`} />
    </button>
    {open && position && createPortal(<div ref={panelRef} id={listId} role="listbox" className={`leasy-dropdown-panel ${position.above ? 'is-above' : ''}`} style={{ top: position.top, left: position.left, width: position.width }}>
      {options.map((option, index) => <div
        role="option"
        aria-selected={option.value === selectedValue}
        aria-disabled={option.disabled || undefined}
        tabIndex={-1}
        id={`${listId}-option-${index}`}
        data-option-index={index}
        key={option.key}
        className={`leasy-dropdown-option ${option.value === selectedValue ? 'is-selected' : ''} ${index === activeIndex ? 'is-active' : ''}`}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => choose(option)}
      >
        <span>{option.label}</span>{option.value === selectedValue && <Check size={16} aria-hidden="true" />}
      </div>)}
    </div>, document.body)}
    {name && <input type="hidden" name={name} value={selectedValue} />}
  </>;
}
