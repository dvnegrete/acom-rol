import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { isWeekend } from '../utils';

export interface EventFormData {
  /** Vacío = reunión adicional con asignaciones. */
  name: string;
  date: string;
  endDate?: string;
  /** Resalta la reunión adicional en el programa. */
  highlighted?: boolean;
  /** La reunión adicional lleva la fila del título del discurso. */
  talk?: boolean;
}

interface EventDialogProps {
  initial: EventFormData;
  /** true = se modifica un evento especial existente. */
  editing: boolean;
  /** Primer y último día del mes del programa. */
  minDate: string;
  maxDate: string;
  /** Fechas que ya tienen reunión, para no duplicarlas. */
  meetingDates: string[];
  onSubmit: (data: EventFormData) => void;
  onClose: () => void;
}

export default function EventDialog({
  initial,
  editing,
  minDate,
  maxDate,
  meetingDates,
  onSubmit,
  onClose,
}: EventDialogProps) {
  const [special, setSpecial] = useState(true);
  const [name, setName] = useState(initial.name);
  const [date, setDate] = useState(initial.date);
  const [endDate, setEndDate] = useState(initial.endDate ?? '');
  const [highlighted, setHighlighted] = useState(true);
  /** null = sin elegir: se marca según la fecha sea o no fin de semana. */
  const [talkChoice, setTalkChoice] = useState<boolean | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const talk = talkChoice ?? (date !== '' && isWeekend(date));
  const duplicated = !special && meetingDates.includes(date);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (duplicated || (special && !name.trim())) return;
    onSubmit({
      name: special ? name.trim() : '',
      date,
      endDate: special && endDate > date ? endDate : undefined,
      highlighted: !special && highlighted,
      talk: !special && talk,
    });
  };

  return (
    <dialog
      ref={dialogRef}
      className="event-dialog no-print"
      aria-labelledby="event-dialog-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
    >
      <form onSubmit={submit}>
        <h3 id="event-dialog-title">{editing ? 'Editar evento' : 'Agregar evento'}</h3>

        {!editing && (
          <fieldset className="event-dialog-type">
            <label className="inline-check">
              <input type="radio" name="event-type" checked={special} onChange={() => setSpecial(true)} />
              Evento especial (uno o varios días, sin asignaciones)
            </label>
            <label className="inline-check">
              <input type="radio" name="event-type" checked={!special} onChange={() => setSpecial(false)} />
              Reunión adicional (un día, con asignaciones)
            </label>
          </fieldset>
        )}

        {special && (
          <div className="form-group">
            <label htmlFor="event-name">Nombre del evento</label>
            <input
              id="event-name"
              value={name}
              required
              pattern=".*\S.*"
              title="Escribe el nombre del evento"
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}

        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="event-start">{special ? 'Desde' : 'Fecha'}</label>
            <input
              id="event-start"
              type="date"
              required
              min={minDate}
              max={maxDate}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          {special && (
            <div className="form-group">
              <label htmlFor="event-end">Hasta (si dura varios días)</label>
              <input
                id="event-end"
                type="date"
                min={date}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          )}
        </div>

        {!special && (
          <div className="event-dialog-type">
            <label className="inline-check">
              <input
                type="checkbox"
                checked={talk}
                onChange={(e) => setTalkChoice(e.target.checked)}
              />
              Añadir un discurso (fila para capturar el título)
            </label>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={highlighted}
                onChange={(e) => setHighlighted(e.target.checked)}
              />
              Resaltar esta reunión en el programa
            </label>
          </div>
        )}

        {duplicated && (
          <p className="event-dialog-error" role="alert">Ya hay una reunión en esa fecha.</p>
        )}

        <div className="form-actions">
          <button type="submit" className="btn-primary">{editing ? 'Aplicar' : 'Agregar'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </dialog>
  );
}
