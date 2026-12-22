import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { MonthHistory } from '../utils';
import { daysBetween, formatShortDate, fromISO, getDayShort } from '../utils';
import { usePointerOutside } from '../usePointerOutside';

interface PersonHistoryProps {
  style: CSSProperties;
  name: string;
  /** Fecha de la casilla desde la que se consulta ("YYYY-MM-DD"). */
  date: string;
  months: MonthHistory[];
  /** Cambia a la siguiente persona sugerida; ausente si no hay más disponibles. */
  onSuggest?: () => void;
  onClose: (restoreFocus: boolean) => void;
}

/** Fechas en que participa una persona: el mes del programa y los anteriores. */
export default function PersonHistory({ style, name, date, months, onSuggest, onClose }: PersonHistoryProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  usePointerOutside(rootRef, () => onClose(false));

  useEffect(() => { rootRef.current?.focus({ preventScroll: true }); }, []);

  // Los meses y sus fechas vienen de la más reciente a la más antigua
  const previous = months.flatMap((m) => m.items).find((item) => item.date < date);
  const days = previous && daysBetween(previous.date, date);

  return (
    <div
      ref={rootRef}
      className="person-picker person-history no-print"
      style={style}
      role="dialog"
      aria-label={`Fechas asignadas de ${name}`}
      tabIndex={-1}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose(true); }}
    >
      <div className="person-history-header">
        <div aria-live="polite">
          <strong>{name}</strong>
          <p>
            {days === undefined
              ? 'Sin asignaciones anteriores a esta fecha'
              : `Vez anterior: ${days} ${days === 1 ? 'día' : 'días'} antes de esta fecha`}
          </p>
        </div>
        <button className="person-history-close" aria-label="Cerrar" onClick={() => onClose(true)}>✕</button>
      </div>

      <div className="person-history-months">
        {months.map((m) => (
          <section key={m.id}>
            <h4>
              {m.title}
              {m.saved && <span>{m.items.length} {m.items.length === 1 ? 'fecha' : 'fechas'}</span>}
            </h4>
            {m.items.length === 0 ? (
              <p className="person-history-empty">{m.saved ? 'Sin asignaciones' : 'No hay programa guardado'}</p>
            ) : (
              <ul>
                {m.items.map((item) => (
                  <li key={item.date} className={item.date === date ? 'current' : ''}>
                    <span className="person-history-date">
                      {getDayShort(fromISO(item.date))} {formatShortDate(fromISO(item.date))}
                    </span>
                    <span className="person-history-roles">
                      {item.roles.map((role, i) => (
                        <span key={i} className={`chip chip-${role.type ?? 'removed'}`}>{role.name}</span>
                      ))}
                      {item.date === date && <em>esta fecha</em>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <button className="btn-secondary person-history-suggest" onClick={onSuggest} disabled={!onSuggest}>
        ⟳ Sugerir otra persona
      </button>
    </div>
  );
}
