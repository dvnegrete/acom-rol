import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Person, RoleConfig } from '../types';
import { compareRotation, eligibleFor, normalizeText } from '../utils';
import type { MonthHistory, RotationHistory } from '../utils';
import { usePointerOutside } from '../usePointerOutside';
import PersonHistory from './PersonHistory';
import { Icon } from './RowAction';

const PICKER_WIDTH = 280;
const PICKER_HEIGHT = 340;
const HISTORY_WIDTH = 320;
const HISTORY_HEIGHT = 420;
/** Alto del encabezado y la barra que quedan fijos arriba, más un margen. */
const TOP_BARS = 126;
const MIN_HEIGHT = 220;

interface PersonSelectProps {
  value: string;
  people: Person[];
  role: RoleConfig;
  /** IDs ya asignados en este mismo evento (para no repetir al sugerir). */
  takenIds: string[];
  /** Asignaciones de cada persona en el programa del mes. */
  counts: Map<string, number>;
  /** Participación en meses anteriores, para desempatar la rotación. */
  history: RotationHistory;
  /** Persona resaltada actualmente en todo el programa. */
  highlightedId: string;
  onChange: (id: string) => void;
  onHighlight: (id: string) => void;
  getPersonName: (id: string) => ReactNode;
  /** Fecha de la reunión ("YYYY-MM-DD"). */
  date: string;
  /** Fechas asignadas de una persona, por mes. */
  getHistory: (id: string) => MonthHistory[];
}

export default function PersonSelect({
  value,
  people,
  role,
  takenIds,
  counts,
  history,
  highlightedId,
  onChange,
  onHighlight,
  getPersonName,
  date,
  getHistory,
}: PersonSelectProps) {
  const [pickerStyle, setPickerStyle] = useState<CSSProperties | null>(null);
  const [historyStyle, setHistoryStyle] = useState<CSSProperties | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  /** Personas ya sugeridas en esta casilla, para recorrerlas todas antes de repetir. */
  const suggestedRef = useRef<{ last: string; ids: string[] }>({ last: '', ids: [] });

  const eligible = people.filter((p) => eligibleFor(p, role.type));
  const available = eligible.filter((p) => p.id !== value && !takenIds.includes(p.id));

  /** Sugiere el siguiente candidato por rotación, sin repetir hasta agotar la lista. */
  const suggest = () => {
    // Si la casilla cambió por otra vía (manual, regenerar), el recorrido empieza de nuevo
    const seen = suggestedRef.current.last === value ? suggestedRef.current.ids : [value];
    const [unseen] = available
      .filter((p) => !seen.includes(p.id))
      .sort(compareRotation(counts, history));
    // Agotada la lista, se repite el recorrido empezando por la sugerencia más antigua
    const nextId = unseen?.id ?? seen.find((id) => available.some((p) => p.id === id));
    if (!nextId) return;

    suggestedRef.current = { last: nextId, ids: [...seen.filter((id) => id !== nextId), nextId] };
    onChange(nextId);
    onHighlight(nextId);
  };

  /** Ventana junto a la casilla, dentro de los límites de la pantalla. */
  const placeBeside = (width: number, height: number): CSSProperties => {
    const rect = buttonRef.current!.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - TOP_BARS;
    const openUp = below < height && above > below;
    // Coordenadas de documento: la ventana acompaña a la casilla al hacer scroll
    return {
      width,
      maxHeight: Math.min(height, Math.max(MIN_HEIGHT, openUp ? above : below)),
      left: window.scrollX + Math.max(8, Math.min(rect.left, viewportWidth - width - 8)),
      top: window.scrollY + (openUp ? rect.top - 4 : rect.bottom + 4),
      transform: openUp ? 'translateY(-100%)' : undefined,
    };
  };

  const openPicker = () => {
    onHighlight(value);
    setPickerStyle(placeBeside(PICKER_WIDTH, PICKER_HEIGHT));
  };

  const openHistory = () => {
    onHighlight(value);
    setHistoryStyle(placeBeside(HISTORY_WIDTH, HISTORY_HEIGHT));
  };

  const highlighted = value !== '' && value === highlightedId;

  return (
    <span className="person-slot">
      <button
        ref={buttonRef}
        className={`person-btn ${!value ? 'person-btn--empty' : ''} ${highlighted ? 'person-btn--highlight' : ''}`}
        onClick={openPicker}
        aria-haspopup="listbox"
        title="Clic para buscar y seleccionar"
      >
        {value ? getPersonName(value) : '—'}
      </button>
      {value && (
        <button
          ref={historyButtonRef}
          className="btn-suggest btn-history no-print"
          onClick={openHistory}
          aria-haspopup="dialog"
          aria-label="Ver sus fechas asignadas"
          title="Ver sus fechas de este mes y los dos anteriores"
        >
          <Icon name="calendar" />
        </button>
      )}
      <button
        className="btn-suggest no-print"
        onClick={suggest}
        disabled={available.length === 0}
        title={
          available.length === 0
            ? 'No hay más personas disponibles para este rol'
            : `Sugerir otro (rotación automática, ${available.length} disponibles)`
        }
      >
        ⟳
      </button>
      {pickerStyle &&
        createPortal(
          <PersonPicker
            style={pickerStyle}
            label={role.name}
            value={value}
            people={eligible}
            takenIds={takenIds}
            counts={counts}
            onSelect={(id) => {
              onChange(id);
              onHighlight(id);
              setPickerStyle(null);
              buttonRef.current?.focus();
            }}
            onClose={(restoreFocus) => {
              setPickerStyle(null);
              if (restoreFocus) buttonRef.current?.focus();
            }}
          />,
          document.body
        )}
      {historyStyle && value &&
        createPortal(
          <PersonHistory
            style={historyStyle}
            name={people.find((p) => p.id === value)?.name ?? '(desconocido)'}
            date={date}
            months={getHistory(value)}
            onSuggest={available.length > 0 ? suggest : undefined}
            onClose={(restoreFocus) => {
              setHistoryStyle(null);
              if (restoreFocus) historyButtonRef.current?.focus();
            }}
          />,
          document.body
        )}
    </span>
  );
}

// ── PersonPicker ──────────────────────────────────────────────────────────────

interface PersonPickerProps {
  style: CSSProperties;
  label: string;
  value: string;
  people: Person[];
  takenIds: string[];
  counts: Map<string, number>;
  onSelect: (id: string) => void;
  onClose: (restoreFocus: boolean) => void;
}

function PersonPicker({
  style,
  label,
  value,
  people,
  takenIds,
  counts,
  onSelect,
  onClose,
}: PersonPickerProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const search = normalizeText(query);
  const matches = people
    .filter((p) => normalizeText(p.name).includes(search))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  // "Sin asignar" solo se ofrece cuando no se está buscando
  const options = [
    ...(search ? [] : [{ id: '', name: '— Sin asignar —' }]),
    ...matches.map((p) => ({ id: p.id, name: p.name })),
  ];

  usePointerOutside(rootRef, () => onClose(false));

  useEffect(() => {
    rootRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose(true);
    } else if (e.key === 'Tab') {
      onClose(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(Math.min(active + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(Math.max(active - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (options[active]) onSelect(options[active].id);
    }
  };

  return (
    <div ref={rootRef} className="person-picker no-print" style={style}>
      <input
        className="person-picker-search"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={options[active] ? `${listId}-${active}` : undefined}
        aria-label={`Buscar persona para ${label}`}
        placeholder="Buscar por nombre…"
        autoComplete="off"
        autoFocus
        value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} className="person-picker-list" role="listbox" aria-label={label}>
        {options.map((o, i) => (
          <li
            key={o.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={o.id === value}
            data-active={i === active}
            className="person-picker-option"
            onMouseMove={() => { if (i !== active) setActive(i); }}
            onClick={() => onSelect(o.id)}
          >
            <span className="person-picker-name">{o.name}</span>
            {o.id && takenIds.includes(o.id) && (
              <span className="person-picker-taken">ya está ese día</span>
            )}
            {o.id && (
              <span className="person-picker-count" title="Asignaciones en el mes">
                {counts.get(o.id) ?? 0}×
              </span>
            )}
          </li>
        ))}
        {matches.length === 0 && (
          <li className="person-picker-empty" role="presentation">
            {people.length === 0
              ? 'Nadie tiene habilitada esta función. Actívala en Personas.'
              : 'Sin resultados para este rol.'}
          </li>
        )}
      </ul>
    </div>
  );
}
