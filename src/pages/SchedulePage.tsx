import { useState, useEffect, Fragment } from 'react';
import type { AppConfig, MonthSchedule, ScheduleEvent, Person } from '../types';
import { configDB, schedulesDB, personsDB } from '../db';
import PersonSelect from '../components/PersonSelect';
import type { RotationHistory } from '../utils';
import { EMPTY_HISTORY, buildHistory, countAssignments, generateSchedule, groupByWeek, fromISO, getDayShort, getMonthName, toISO } from '../utils';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const MONTH_SHORT = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

/** Meses anteriores que se consideran para continuar la rotación. */
const HISTORY_MONTHS = 3;

const loadHistory = async (year: number, month: number) =>
  buildHistory(await schedulesDB.getPrevious(year, month, HISTORY_MONTHS));

interface SchedulePageProps {
  /** Informa si hay cambios sin guardar, para avisar antes de salir. */
  onDirtyChange: (dirty: boolean) => void;
}

export default function SchedulePage({ onDirtyChange }: SchedulePageProps) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [schedule, setSchedule] = useState<MonthSchedule | null>(null);
  const [saved, setSaved] = useState(false);
  const [history, setHistory] = useState<RotationHistory>(EMPTY_HISTORY);
  /** Persona resaltada en todo el programa ('' = ninguna). */
  const [highlightedId, setHighlightedId] = useState('');

  useEffect(() => {
    configDB.get().then(setConfig);
    personsDB.getAll().then(setPeople);
  }, []);

  const scheduleId = `${year}-${String(month).padStart(2, '0')}`;
  const dirty = schedule !== null && !saved;

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  /** Muestra un programa que ya está guardado en la base de datos. */
  const show = (sched: MonthSchedule, hist: RotationHistory) => {
    setSchedule(sched);
    setHistory(hist);
    setHighlightedId('');
    setSaved(true);
  };

  const confirmDiscard = () =>
    !dirty ||
    confirm(
      `Hay cambios sin guardar en ${getMonthName(schedule.month)} ${schedule.year}. ¿Continuar y perderlos?`
    );

  const generate = async () => {
    if (!config || config.roles.length === 0) {
      alert('Configura los roles primero en la pestaña Configuración.');
      return;
    }
    if (config.eventDays.length === 0) {
      alert('Configura al menos un día de evento en Configuración.');
      return;
    }
    const isShown = schedule?.id === scheduleId;
    // Si es el mismo mes, la confirmación de regenerar ya cubre los cambios sin guardar
    if (!isShown && !confirmDiscard()) return;

    const existing = await schedulesDB.get(scheduleId);
    const hist = await loadHistory(year, month);
    if (
      (existing || isShown) &&
      !confirm('Ya existe un programa para este mes. ¿Regenerar? Se reemplazará el programa guardado y se perderán sus cambios.')
    ) {
      if (existing && !isShown) show(existing, hist);
      return;
    }

    const newSched = generateSchedule(year, month, config.eventDays, config.roles, people, hist);
    show(newSched, hist);
    await persist(newSched);
  };

  const load = async () => {
    const existing = await schedulesDB.get(scheduleId);
    if (!existing) {
      alert('No hay programa guardado para este mes. Usa "Generar".');
      return;
    }
    if (!confirmDiscard()) return;
    show(existing, await loadHistory(year, month));
  };

  const persist = async (sched: MonthSchedule) => {
    try {
      await schedulesDB.put(sched);
      setSaved(true);
    } catch {
      setSaved(false);
      alert('No se pudo guardar el programa en este navegador.');
    }
  };

  // ── Mutadores de schedule ──────────────────────────────────────────────────

  const updateAssignment = (eventId: string, roleId: string, idx: number, personId: string) => {
    setSchedule((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        events: prev.events.map((ev) =>
          ev.id !== eventId
            ? ev
            : {
                ...ev,
                assignments: ev.assignments.map((a) => {
                  if (a.roleId !== roleId) return a;
                  const ids = [...a.personIds];
                  ids[idx] = personId;
                  return { ...a, personIds: ids };
                }),
              }
        ),
      };
    });
    setSaved(false);
  };

  const toggleCancelled = (eventId: string) => {
    setSchedule((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, cancelled: !ev.cancelled } : ev
        ),
      };
    });
    setSaved(false);
  };

  const updateCancelMessage = (eventId: string, msg: string) => {
    setSchedule((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, cancelMessage: msg } : ev
        ),
      };
    });
    setSaved(false);
  };

  const addExtraEvent = (week: number, existingDates: string[]) => {
    if (!schedule || !config) return;
    const input = prompt(
      `Día del mes para el evento adicional en la semana ${week} (1–31):`
    );
    if (!input) return;
    const day = parseInt(input, 10);
    if (isNaN(day) || day < 1 || day > 31) { alert('Día inválido.'); return; }
    const dateObj = new Date(schedule.year, schedule.month - 1, day);
    if (dateObj.getMonth() + 1 !== schedule.month) { alert('Ese día no existe en el mes.'); return; }
    const dateStr = toISO(dateObj);
    if (existingDates.includes(dateStr)) { alert('Ya existe un evento en esa fecha.'); return; }

    const newEvent: ScheduleEvent = {
      id: `ev-extra-${Date.now()}`,
      date: dateStr,
      cancelled: false,
      cancelMessage: '',
      assignments: config.roles.map((role) => ({
        roleId: role.id,
        personIds: Array(role.count).fill(''),
      })),
    };
    setSchedule((prev) => {
      if (!prev) return prev;
      const events = [...prev.events, newEvent].sort((a, b) => a.date.localeCompare(b.date));
      return { ...prev, events };
    });
    setSaved(false);
  };

  const removeEvent = (eventId: string) => {
    if (!confirm('¿Eliminar este evento de la programación?')) return;
    setSchedule((prev) => {
      if (!prev) return prev;
      return { ...prev, events: prev.events.filter((ev) => ev.id !== eventId) };
    });
    setSaved(false);
  };

  const getPersonName = (id: string) =>
    id ? (people.find((p) => p.id === id)?.name ?? '(desconocido)') : '';

  const counts = countAssignments(schedule?.events ?? []);
  const highlightedCount = counts.get(highlightedId) ?? 0;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="page schedule-page">
      {/* Controles — ocultos al imprimir */}
      <div className="schedule-header no-print">
        <h2>Programación</h2>
        <div className="schedule-controls">
          <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {MONTHS.map((m) => (
              <option key={m} value={m}>{MONTH_SHORT[m - 1]}</option>
            ))}
          </select>
          <input
            type="number"
            value={year}
            min={2020}
            max={2035}
            style={{ width: 80 }}
            onChange={(e) => setYear(Number(e.target.value))}
          />
          <button className="btn-primary" onClick={generate}>
            Generar
          </button>
          <button className="btn-secondary" onClick={load}>
            Cargar
          </button>
          {schedule && (
            <>
              <button
                className={saved ? 'btn-secondary btn-saved' : 'btn-secondary'}
                onClick={() => persist(schedule)}
              >
                {saved ? '✓ Guardado' : 'Guardar'}
              </button>
              <button className="btn-primary" onClick={() => window.print()}>
                Imprimir / PDF
              </button>
            </>
          )}
        </div>
      </div>

      {/* Documento imprimible */}
      {schedule && config ? (
        <div className="schedule-document">
          <div className="schedule-title">
            <p className="schedule-label">Programa - {schedule.year}</p>
            <p className="schedule-month">
              {getMonthName(schedule.month).toUpperCase()} {schedule.year}
            </p>
          </div>

          <ScheduleTable
            schedule={schedule}
            config={config}
            people={people}
            counts={counts}
            history={history}
            highlightedId={highlightedId}
            onHighlight={setHighlightedId}
            onUpdateAssignment={updateAssignment}
            onToggleCancelled={toggleCancelled}
            onUpdateCancelMessage={updateCancelMessage}
            onAddExtraEvent={addExtraEvent}
            onRemoveEvent={removeEvent}
            getPersonName={getPersonName}
          />

          {highlightedId && (
            <div className="highlight-bar no-print" role="status">
              <span>
                <strong>{getPersonName(highlightedId)}</strong>{' '}
                aparece {highlightedCount} {highlightedCount === 1 ? 'vez' : 'veces'} en el mes
              </span>
              <button className="btn-secondary btn-sm" onClick={() => setHighlightedId('')}>
                Quitar resaltado
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="empty-state no-print">
          <p>Selecciona un mes y haz clic en <strong>Generar</strong> para crear el programa.</p>
        </div>
      )}
    </div>
  );
}

// ── ScheduleTable ─────────────────────────────────────────────────────────────

interface TableProps {
  schedule: MonthSchedule;
  config: AppConfig;
  people: Person[];
  counts: Map<string, number>;
  history: RotationHistory;
  highlightedId: string;
  onHighlight: (id: string) => void;
  onUpdateAssignment: (eventId: string, roleId: string, idx: number, personId: string) => void;
  onToggleCancelled: (eventId: string) => void;
  onUpdateCancelMessage: (eventId: string, msg: string) => void;
  onAddExtraEvent: (week: number, existingDates: string[]) => void;
  onRemoveEvent: (eventId: string) => void;
  getPersonName: (id: string) => string;
}

function ScheduleTable({
  schedule,
  config,
  people,
  counts,
  history,
  highlightedId,
  onHighlight,
  onUpdateAssignment,
  onToggleCancelled,
  onUpdateCancelMessage,
  onAddExtraEvent,
  onRemoveEvent,
  getPersonName,
}: TableProps) {
  const weekGroups = groupByWeek(schedule.events);
  const sortedWeeks = Array.from(weekGroups.entries()).sort(([a], [b]) => a - b);
  const allDates = schedule.events.map((e) => e.date);

  // Agrupar: ushers en una columna, el resto columnas individuales
  const usherRoles    = config.roles.filter((r) => r.type === 'usher');
  const nonUsherRoles = config.roles.filter((r) => r.type !== 'usher');
  // Columnas visibles de roles: 1 para todos los ushers (si hay) + una por cada otro rol
  const visibleRoleCols = (usherRoles.length > 0 ? 1 : 0) + nonUsherRoles.length;

  const isPuerta = (role: { name: string }) =>
    role.name.toLowerCase().includes('puerta');

  return (
    <div className="table-wrapper">
      <table className="schedule-table">
        <thead>
          <tr>
            <th className="col-sem">Sem.</th>
            <th className="col-day">Día</th>
            <th className="col-date">Fecha</th>
            {/* Columna agrupada de acomodadores */}
            {usherRoles.length > 0 && (
              <th>
                Acomodadores
                <span className="th-count"> ({usherRoles.reduce((s, r) => s + r.count, 0)})</span>
              </th>
            )}
            {/* Columnas individuales para el resto de roles */}
            {nonUsherRoles.map((role) => (
              <th key={role.id}>
                {role.name}
                <span className="th-count"> ({role.count})</span>
              </th>
            ))}
            <th className="col-actions no-print">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {sortedWeeks.map(([week, events]) => (
            <Fragment key={week}>
              {events.map((ev, idx) => {
                const date = fromISO(ev.date);
                const eventTakenIds = ev.assignments.flatMap((a) => a.personIds).filter(Boolean);
                return (
                  <tr key={ev.id} className={ev.cancelled ? 'row-cancelled' : ''}>
                    {idx === 0 && (
                      <td rowSpan={events.length} className="cell-week">{week}</td>
                    )}

                    {ev.cancelled ? (
                      <td colSpan={2 + visibleRoleCols} className="cell-cancel">
                        <span className="cancel-x">✕</span>
                        <input
                          className="cancel-input"
                          value={ev.cancelMessage}
                          placeholder="Descripción (ej: No hay reunión)"
                          onChange={(e) => onUpdateCancelMessage(ev.id, e.target.value)}
                        />
                        <span className="cancel-print-text">{ev.cancelMessage || 'Evento cancelado'}</span>
                      </td>
                    ) : (
                      <>
                        <td className="cell-day">{getDayShort(date)}</td>
                        <td className="cell-date">{date.getDate()}</td>

                        {/* Celda única con todos los acomodadores */}
                        {usherRoles.length > 0 && (
                          <td className="cell-assignment cell-ushers">
                            {usherRoles.map((role) => {
                              const assignment = ev.assignments.find((a) => a.roleId === role.id);
                              const esPuerta = isPuerta(role);
                              return Array.from({ length: role.count }, (_, i) => {
                                const slotValue = assignment?.personIds[i] ?? '';
                                const takenIds = eventTakenIds.filter((id) => id !== slotValue);
                                return (
                                  <PersonSelect
                                    key={`${role.id}-${i}`}
                                    value={slotValue}
                                    people={people}
                                    role={role}
                                    takenIds={takenIds}
                                    counts={counts}
                                    history={history}
                                    highlightedId={highlightedId}
                                    onHighlight={onHighlight}
                                    onChange={(id) => onUpdateAssignment(ev.id, role.id, i, id)}
                                    getPersonName={(id) => {
                                      const base = getPersonName(id);
                                      if (!base) return base;
                                      return esPuerta
                                        ? <>{base} <span className="label-puerta">(puerta)</span></>
                                        : base;
                                    }}
                                  />
                                );
                              });
                            })}
                          </td>
                        )}

                        {/* Celda individual por cada rol no-usher */}
                        {nonUsherRoles.map((role) => {
                          const assignment = ev.assignments.find((a) => a.roleId === role.id);
                          return (
                            <td key={role.id} className="cell-assignment">
                              {Array.from({ length: role.count }, (_, i) => {
                                const slotValue = assignment?.personIds[i] ?? '';
                                const takenIds = eventTakenIds.filter((id) => id !== slotValue);
                                return (
                                  <PersonSelect
                                    key={i}
                                    value={slotValue}
                                    people={people}
                                    role={role}
                                    takenIds={takenIds}
                                    counts={counts}
                                    history={history}
                                    highlightedId={highlightedId}
                                    onHighlight={onHighlight}
                                    onChange={(id) => onUpdateAssignment(ev.id, role.id, i, id)}
                                    getPersonName={getPersonName}
                                  />
                                );
                              })}
                            </td>
                          );
                        })}
                      </>
                    )}

                    <td className="cell-row-actions no-print">
                      <button
                        className={`btn-xs ${ev.cancelled ? 'btn-warning' : 'btn-outline'}`}
                        title={ev.cancelled ? 'Restaurar evento' : 'Cancelar evento'}
                        onClick={() => onToggleCancelled(ev.id)}
                      >
                        {ev.cancelled ? '↩' : '✕'}
                      </button>
                      <button
                        className="btn-xs btn-danger"
                        title="Eliminar fila"
                        onClick={() => onRemoveEvent(ev.id)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}

              <tr className="row-extra no-print">
                <td colSpan={3 + visibleRoleCols + 1}>
                  <button
                    className="btn-add-event"
                    onClick={() => onAddExtraEvent(week, allDates)}
                  >
                    + Agregar evento a la semana {week}
                  </button>
                </td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
