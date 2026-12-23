import { useState, useEffect, Fragment } from 'react';
import type { AppConfig, Assignment, CleaningConfig, MonthSchedule, Period, ScheduleEvent, Person } from '../types';
import { configDB, schedulesDB, personsDB } from '../db';
import EventDialog from '../components/EventDialog';
import type { EventFormData } from '../components/EventDialog';
import PersonSelect from '../components/PersonSelect';
import RowAction, { Icon } from '../components/RowAction';
import { fitOnPrint } from '../printFit';
import type { RotationHistory } from '../utils';
import { EMPTY_HISTORY, buildHistory, assignCleaning, countAssignments, formatDateRange, formatShortDate, generateSchedule, groupByWeek, fromISO, getDayShort, getMonthName, hasTalk, normalizeText, personHistory, toISO, weekStart } from '../utils';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const MONTH_SHORT = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

const MIN_YEAR = 2020;
const MAX_YEAR = 2035;
const YEARS = Array.from({ length: MAX_YEAR - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i);

/** Meses anteriores que se consideran para continuar la rotación. */
const HISTORY_MONTHS = 3;

/** Meses anteriores que se muestran al consultar las fechas de una persona. */
const PERSON_HISTORY_MONTHS = 2;

const loadHistory = async (year: number, month: number) =>
  buildHistory(await schedulesDB.getPrevious(year, month, HISTORY_MONTHS));

/** Por fecha; un evento especial va antes que la reunión del mismo día. */
const sortEvents = (events: ScheduleEvent[]) =>
  events.sort((a, b) => a.date.localeCompare(b.date) || Number(!a.name) - Number(!b.name));

/** Asigna una persona; crea el puesto si se agregó después de generar el programa. */
const setAssignment = (list: Assignment[], roleId: string, idx: number, personId: string) => {
  const current = list.find((a) => a.roleId === roleId)?.personIds ?? [];
  const personIds = Array.from({ length: Math.max(current.length, idx + 1) }, (_, i) =>
    i === idx ? personId : current[i] ?? ''
  );
  return [...list.filter((a) => a.roleId !== roleId), { roleId, personIds }];
};

/** Indicación junto al nombre del acomodador, según el nombre de su puesto. */
const slotLabel = (roleName: string) => {
  const name = normalizeText(roleName);
  if (name.includes('puerta')) return 'puerta';
  if (name.includes('microfono')) return 'micrófono';
  return '';
};

interface SchedulePageProps {
  period: Period;
  onPeriodChange: (period: Period) => void;
  /** Informa si hay cambios sin guardar, para avisar antes de salir. */
  onDirtyChange: (dirty: boolean) => void;
}

export default function SchedulePage({ period, onPeriodChange, onDirtyChange }: SchedulePageProps) {
  const { year, month } = period;
  /** undefined = todavía se está leyendo. */
  const [config, setConfig] = useState<AppConfig | null>();
  const [people, setPeople] = useState<Person[]>([]);
  /** null = el mes no tiene programa. */
  const [schedule, setSchedule] = useState<MonthSchedule | null>(null);
  /** Ya se leyó algún mes; antes de eso no se sabe si existe programa. */
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [history, setHistory] = useState<RotationHistory>(EMPTY_HISTORY);
  /** Formulario de evento abierto; `id` indica el evento que se edita. */
  const [eventForm, setEventForm] = useState<{ id?: string; initial: EventFormData } | null>(null);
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

  useEffect(fitOnPrint, []);

  // El programa del mes elegido se abre solo
  useEffect(() => {
    let current = true;
    Promise.all([schedulesDB.get(scheduleId), loadHistory(year, month)])
      .then(([existing, hist]) => {
        if (!current) return; // Se cambió de mes antes de terminar de leer
        if (existing) show(existing, hist);
        else {
          setSchedule(null);
          setHighlightedId('');
        }
        setLoaded(true);
      })
      .catch(() => {
        if (current) alert('No se pudo leer el programa guardado en este navegador.');
      });
    return () => { current = false; };
  }, [scheduleId, year, month]);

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
    // Pudo crearse en otra ventana después de abrir esta
    const existing = schedule ?? await schedulesDB.get(scheduleId);
    const hist = await loadHistory(year, month);
    if (
      existing &&
      !confirm('Ya existe un programa para este mes. ¿Regenerar? Se reemplazará el programa guardado y se perderán sus cambios. Se conservan el título de la hoja, los eventos especiales y los títulos de discurso.')
    ) {
      if (!schedule) show(existing, hist);
      return;
    }

    const newSched = generateSchedule(year, month, config.eventDays, config.roles, people, hist);
    if (config.cleaning?.enabled) {
      newSched.events = assignCleaning(newSched.events, config.cleaning, hist.lastCleaning);
    }
    // Lo capturado a mano que no depende del reparto se conserva
    const previous = existing?.events ?? [];
    newSched.title = existing?.title;
    const talks = new Map(
      previous
        .filter((ev) => !ev.name)
        .map(({ date, talkTitle, talkHidden }) => [date, { talkTitle, talkHidden }])
    );
    newSched.events = sortEvents([
      ...newSched.events.map((ev) => ({ ...ev, ...talks.get(ev.date) })),
      ...previous.filter((ev) => ev.name),
    ]);
    show(newSched, hist);
    await persist(newSched);
  };

  /** Cambia de mes; new Date ajusta el año al pasar de diciembre o de enero. */
  const goTo = (nextYear: number, nextMonth: number) => {
    if (!confirmDiscard()) return;
    const next = new Date(nextYear, nextMonth - 1, 1);
    onPeriodChange({ year: next.getFullYear(), month: next.getMonth() + 1 });
  };

  /** Vuelve a la última versión guardada del mes. */
  const discard = async () => {
    if (!confirm('¿Descartar los cambios y volver a la última versión guardada?')) return;
    const existing = await schedulesDB.get(scheduleId);
    if (existing) show(existing, history);
    else setSchedule(null);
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
                assignments: setAssignment(ev.assignments, roleId, idx, personId),
              }
        ),
      };
    });
    setSaved(false);
  };

  const updateCleaning = (eventId: string, idx: number, group: number) => {
    setSchedule((prev) => {
      const target = prev?.events.find((ev) => ev.id === eventId);
      if (!prev || !target) return prev;
      const cleaning = Array.from(
        { length: Math.max(target.cleaning?.length ?? 0, idx + 1) },
        (_, i) => (i === idx ? group : target.cleaning?.[i] ?? 0)
      );
      const weekly = config?.cleaning?.frequency === 'week';
      return {
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId || (weekly && !ev.name && weekStart(ev.date) === weekStart(target.date))
            ? { ...ev, cleaning }
            : ev
        ),
      };
    });
    setSaved(false);
  };

  /** Reparte de nuevo solo la limpieza, sin tocar a las personas asignadas. */
  const reassignCleaning = () => {
    const cleaning = config?.cleaning;
    if (!schedule || !cleaning) return;
    if (
      schedule.events.some((ev) => ev.cleaning?.some(Boolean)) &&
      !confirm('¿Volver a repartir la limpieza de este mes? Se perderán los grupos elegidos a mano.')
    ) return;
    setSchedule({
      ...schedule,
      events: assignCleaning(schedule.events, cleaning, history.lastCleaning),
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

  const toggleHighlighted = (eventId: string) => {
    setSchedule((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, highlighted: !ev.highlighted } : ev
        ),
      };
    });
    setSaved(false);
  };

  const updateTalkTitle = (eventId: string, talkTitle: string) => {
    setSchedule((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        events: prev.events.map((ev) => (ev.id === eventId ? { ...ev, talkTitle } : ev)),
      };
    });
    setSaved(false);
  };

  /** Quita o vuelve a mostrar la fila del discurso; el texto escrito se conserva. */
  const toggleTalk = (eventId: string) => {
    setSchedule((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        events: prev.events.map((ev) =>
          ev.id === eventId ? { ...ev, talkHidden: hasTalk(ev) } : ev
        ),
      };
    });
    setSaved(false);
  };

  const updateTitle = (title: string) => {
    setSchedule((prev) => prev && { ...prev, title });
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

  const openNewEvent = (week: string) => {
    if (!schedule) return;
    const firstDay = toISO(new Date(schedule.year, schedule.month - 1, 1));
    setEventForm({ initial: { name: '', date: week > firstDay ? week : firstDay } });
  };

  const openEditEvent = (ev: ScheduleEvent) =>
    setEventForm({ id: ev.id, initial: { name: ev.name ?? '', date: ev.date, endDate: ev.endDate } });

  const submitEvent = ({ name, date, endDate, highlighted, talk }: EventFormData) => {
    if (!schedule || !config || !eventForm) return;
    const event: ScheduleEvent = {
      id: eventForm.id ?? `ev-extra-${Date.now()}`,
      date,
      cancelled: false,
      cancelMessage: '',
      ...(name
        ? { name, endDate, assignments: [] }
        : {
            highlighted,
            talkHidden: !talk,
            assignments: config.roles.map((role) => ({
              roleId: role.id,
              personIds: Array(role.count).fill(''),
            })),
            // Con turno semanal, el día extra lo limpian los grupos de esa semana
            cleaning:
              config.cleaning?.frequency === 'week'
                ? schedule.events.find((ev) => !ev.name && weekStart(ev.date) === weekStart(date))?.cleaning
                : undefined,
          }),
    };
    setSchedule({
      ...schedule,
      events: sortEvents([...schedule.events.filter((ev) => ev.id !== event.id), event]),
    });
    setSaved(false);
    setEventForm(null);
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
  const defaultTitle = `Programa ${schedule?.year ?? year}`;
  const highlightedCount = counts.get(highlightedId) ?? 0;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="page schedule-page">
      {/* Controles — ocultos al imprimir */}
      <div className="schedule-header no-print">
        <h2>Programación</h2>
        <div className="schedule-controls">
          <div className="month-nav">
            <button
              className="btn-secondary"
              aria-label="Mes anterior"
              title="Mes anterior"
              disabled={year === MIN_YEAR && month === 1}
              onClick={() => goTo(year, month - 1)}
            >
              ‹
            </button>
            <select aria-label="Mes" value={month} onChange={(e) => goTo(year, Number(e.target.value))}>
              {MONTHS.map((m) => (
                <option key={m} value={m}>{MONTH_SHORT[m - 1]}</option>
              ))}
            </select>
            <select aria-label="Año" value={year} onChange={(e) => goTo(Number(e.target.value), month)}>
              {YEARS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button
              className="btn-secondary"
              aria-label="Mes siguiente"
              title="Mes siguiente"
              disabled={year === MAX_YEAR && month === 12}
              onClick={() => goTo(year, month + 1)}
            >
              ›
            </button>
          </div>
          {schedule && config && (
            <>
              <button
                className={saved ? 'btn-secondary btn-saved' : 'btn-primary'}
                onClick={() => persist(schedule)}
              >
                {saved ? '✓ Guardado' : 'Guardar'}
              </button>
              {dirty && (
                <button
                  className="btn-secondary"
                  onClick={discard}
                  title="Volver a la última versión guardada"
                >
                  Descartar
                </button>
              )}
              <button
                className="btn-secondary"
                onClick={generate}
                title="Repartir de nuevo a todas las personas del mes"
              >
                Regenerar
              </button>
              {config.cleaning?.enabled && (
                <button
                  className="btn-secondary"
                  onClick={reassignCleaning}
                  title="Reparte los grupos de limpieza sin cambiar a las personas"
                >
                  Asignar limpieza
                </button>
              )}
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
            <input
              className="schedule-label schedule-title-input no-print"
              aria-label="Título de la hoja"
              title="Clic para editar el título"
              value={schedule.title ?? defaultTitle}
              placeholder={defaultTitle}
              onChange={(e) => updateTitle(e.target.value)}
            />
            <p className="schedule-label schedule-title-print">
              {schedule.title?.trim() || defaultTitle}
            </p>
            <p className="schedule-month">
              {getMonthName(schedule.month).toUpperCase()} {schedule.year}
            </p>
          </div>

          <ScheduleTable
            schedule={schedule}
            title={schedule.title?.trim() || defaultTitle}
            config={config}
            people={people}
            counts={counts}
            history={history}
            highlightedId={highlightedId}
            onHighlight={setHighlightedId}
            onUpdateAssignment={updateAssignment}
            onUpdateCleaning={updateCleaning}
            onToggleCancelled={toggleCancelled}
            onToggleHighlighted={toggleHighlighted}
            onUpdateCancelMessage={updateCancelMessage}
            onUpdateTalkTitle={updateTalkTitle}
            onToggleTalk={toggleTalk}
            onAddEvent={openNewEvent}
            onEditEvent={openEditEvent}
            onRemoveEvent={removeEvent}
            getPersonName={getPersonName}
          />

          {eventForm && (
            <EventDialog
              initial={eventForm.initial}
              editing={eventForm.id !== undefined}
              minDate={toISO(new Date(schedule.year, schedule.month - 1, 1))}
              maxDate={toISO(new Date(schedule.year, schedule.month, 0))}
              meetingDates={schedule.events.filter((ev) => !ev.name).map((ev) => ev.date)}
              onSubmit={submitEvent}
              onClose={() => setEventForm(null)}
            />
          )}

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
      ) : loaded && config !== undefined && (
        <div className="empty-state no-print">
          {config ? (
            <>
              <p>
                No existe un programa para{' '}
                <strong>{getMonthName(month).toLowerCase()} de {year}</strong>.
              </p>
              <button className="btn-primary btn-lg" onClick={generate}>
                Generar programa de {getMonthName(month).toLowerCase()}
              </button>
            </>
          ) : (
            <p>
              Antes de crear un programa, revisa los días y puestos en la pestaña{' '}
              <strong>Configuración</strong> y guárdalos.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── ScheduleTable ─────────────────────────────────────────────────────────────

interface TableProps {
  schedule: MonthSchedule;
  /** Título de la hoja, para repetirlo si se imprime en varias. */
  title: string;
  config: AppConfig;
  people: Person[];
  counts: Map<string, number>;
  history: RotationHistory;
  highlightedId: string;
  onHighlight: (id: string) => void;
  onUpdateAssignment: (eventId: string, roleId: string, idx: number, personId: string) => void;
  onUpdateCleaning: (eventId: string, idx: number, group: number) => void;
  onToggleCancelled: (eventId: string) => void;
  onToggleHighlighted: (eventId: string) => void;
  onUpdateCancelMessage: (eventId: string, msg: string) => void;
  onUpdateTalkTitle: (eventId: string, title: string) => void;
  onToggleTalk: (eventId: string) => void;
  /** Recibe el lunes de la semana (YYYY-MM-DD). */
  onAddEvent: (week: string) => void;
  onEditEvent: (ev: ScheduleEvent) => void;
  onRemoveEvent: (eventId: string) => void;
  getPersonName: (id: string) => string;
}

function ScheduleTable({
  schedule,
  title,
  config,
  people,
  counts,
  history,
  highlightedId,
  onHighlight,
  onUpdateAssignment,
  onUpdateCleaning,
  onToggleCancelled,
  onToggleHighlighted,
  onUpdateCancelMessage,
  onUpdateTalkTitle,
  onToggleTalk,
  onAddEvent,
  onEditEvent,
  onRemoveEvent,
  getPersonName,
}: TableProps) {
  const weekGroups = groupByWeek(schedule.events);
  const getHistory = (personId: string) =>
    personHistory(personId, schedule, history.schedules, config.roles, PERSON_HISTORY_MONTHS);
  const sortedWeeks = Array.from(weekGroups.entries()).sort(([a], [b]) => a - b);

  // Orden de columnas: Presidente, Lector, Acomodadores (agrupados) y Limpieza
  const usherRoles    = config.roles.filter((r) => r.type === 'usher');
  const nonUsherRoles = [
    ...config.roles.filter((r) => r.type === 'supervisor'),
    ...config.roles.filter((r) => r.type === 'assistant'),
  ];
  const cleaning = config.cleaning?.enabled ? config.cleaning : null;
  // Columnas visibles: 1 para todos los ushers (si hay) + una por cada otro rol + limpieza
  const visibleRoleCols = (usherRoles.length > 0 ? 1 : 0) + nonUsherRoles.length + (cleaning ? 1 : 0);

  return (
    <div className="table-wrapper">
      <p className="actions-legend no-print">
        <span><Icon name="calendar" /> Ver las fechas de la persona</span>
        <span><Icon name="star" /> Resaltar la reunión</span>
        <span><Icon name="cancel" /> Cancelar: la fila queda con un aviso</span>
        <span><Icon name="trash" /> Eliminar: quita la fila</span>
      </p>
      <table className="schedule-table">
        <thead>
          {/* Solo al imprimir en varias hojas: el navegador repite el thead en cada una */}
          <tr className="row-print-title">
            <th colSpan={2 + visibleRoleCols}>
              <div className="schedule-title">
                <p className="schedule-label">{title}</p>
                <p className="schedule-month">
                  {getMonthName(schedule.month).toUpperCase()} {schedule.year}
                </p>
              </div>
            </th>
          </tr>
          <tr>
            <th className="col-sem">Sem.</th>
            <th className="col-day">Día</th>
            <th className="col-date">Fecha</th>
            {/* Columnas individuales para el resto de roles */}
            {nonUsherRoles.map((role) => (
              <th key={role.id} className="col-role">
                {role.name}
              </th>
            ))}
            {/* Columna agrupada de acomodadores */}
            {usherRoles.length > 0 && (
              <th>
                Acomodadores
              </th>
            )}
            {cleaning && <th className="col-cleaning">Limpieza</th>}
            <th className="col-actions no-print">Acciones</th>
          </tr>
        </thead>
        <tbody>
          {sortedWeeks.map(([week, events]) => (
            <Fragment key={week}>
              {events.map((ev, idx) => {
                const date = fromISO(ev.date);
                const talk = hasTalk(ev);
                // Día, fecha y acciones abarcan también la fila del discurso
                const span = talk ? 2 : 1;
                const eventTakenIds = ev.assignments.flatMap((a) => a.personIds).filter(Boolean);
                return (
                  <Fragment key={ev.id}>
                    <tr className={
                        ev.name
                          ? 'row-special'
                          : ev.cancelled
                            ? 'row-cancelled'
                            : ev.highlighted
                              ? 'row-highlighted'
                              : talk
                                ? 'row-with-talk'
                                : ''
                      }>
                      {idx === 0 && (
                        <td rowSpan={events.length + events.filter(hasTalk).length} className="cell-week">{week}</td>
                      )}

                      {ev.name ? (
                        <td colSpan={2 + visibleRoleCols} className="cell-special">
                          <span className="special-date">{formatDateRange(ev.date, ev.endDate)}</span>
                          <span className="special-name">{ev.name}</span>
                        </td>
                      ) : ev.cancelled ? (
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
                          <td rowSpan={span} className="cell-day">{getDayShort(date)}</td>
                          <td rowSpan={span} className="cell-date">{formatShortDate(date)}</td>

                          {/* Celda individual por cada rol no-usher */}
                          {nonUsherRoles.map((role) => {
                            const assignment = ev.assignments.find((a) => a.roleId === role.id);
                            return (
                              <td key={role.id} className="cell-assignment" data-label={role.name}>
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
                                      date={ev.date}
                                      getHistory={getHistory}
                                      onChange={(id) => onUpdateAssignment(ev.id, role.id, i, id)}
                                      getPersonName={getPersonName}
                                    />
                                  );
                                })}
                              </td>
                            );
                          })}

                          {/* Celda única con todos los acomodadores */}
                          {usherRoles.length > 0 && (
                            <td className="cell-assignment cell-ushers" data-label="Acomodadores">
                              {usherRoles.map((role) => {
                                const assignment = ev.assignments.find((a) => a.roleId === role.id);
                                const label = slotLabel(role.name);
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
                                      date={ev.date}
                                      getHistory={getHistory}
                                      onChange={(id) => onUpdateAssignment(ev.id, role.id, i, id)}
                                      getPersonName={(id) => {
                                        const base = getPersonName(id);
                                        if (!base) return base;
                                        return label
                                          ? <>{base} <span className="slot-label">({label})</span></>
                                          : base;
                                      }}
                                    />
                                  );
                                });
                              })}
                            </td>
                          )}

                          {cleaning && (
                            <td className="cell-cleaning" data-label="Limpieza">
                              <CleaningCell
                                value={ev.cleaning ?? []}
                                cleaning={cleaning}
                                onChange={(i, group) => onUpdateCleaning(ev.id, i, group)}
                              />
                            </td>
                          )}
                        </>
                      )}

                      <td rowSpan={span} className="cell-row-actions no-print">
                        <div className="row-actions">
                          {!ev.name && !ev.cancelled && (
                            <RowAction
                              icon="star"
                              label={ev.highlighted ? 'Quitar resaltado de la reunión' : 'Resaltar reunión'}
                              pressed={ev.highlighted ?? false}
                              onClick={() => onToggleHighlighted(ev.id)}
                            />
                          )}
                          {ev.name ? (
                            <RowAction icon="edit" label="Editar evento" onClick={() => onEditEvent(ev)} />
                          ) : ev.cancelled ? (
                            <RowAction
                              icon="restore"
                              label="Restaurar reunión"
                              onClick={() => onToggleCancelled(ev.id)}
                            />
                          ) : (
                            <RowAction
                              icon="cancel"
                              label="Cancelar reunión (la fila queda con un aviso)"
                              onClick={() => onToggleCancelled(ev.id)}
                            />
                          )}
                          <RowAction
                            icon="trash"
                            label="Eliminar la fila del programa"
                            onClick={() => onRemoveEvent(ev.id)}
                          />
                          {!ev.name && !ev.cancelled && ev.talkHidden && (
                            <RowAction
                              icon="talk"
                              label="Agregar el título del discurso"
                              onClick={() => onToggleTalk(ev.id)}
                            />
                          )}
                        </div>
                      </td>
                    </tr>

                    {talk && (
                      <tr className={`row-talk ${ev.highlighted ? 'row-highlighted' : ''}`}>
                        <td colSpan={visibleRoleCols} className="cell-talk">
                          <div className="talk-row">
                            <label className="talk-title">
                              <span className="talk-label">Título del Discurso:</span>
                              <input
                                className="talk-input no-print"
                                value={ev.talkTitle ?? ''}
                                placeholder="Escribe el título"
                                onChange={(e) => onUpdateTalkTitle(ev.id, e.target.value)}
                              />
                              <span className="talk-print-text">{ev.talkTitle}</span>
                            </label>
                            <span className="no-print">
                              <RowAction
                                icon="trash"
                                label="Quitar el título del discurso de esta reunión"
                                onClick={() => onToggleTalk(ev.id)}
                              />
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}

              <tr className="row-extra no-print">
                <td colSpan={3 + visibleRoleCols + 1}>
                  <button
                    className="btn-add-event"
                    onClick={() => onAddEvent(weekStart(events[0].date))}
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

// ── CleaningCell ──────────────────────────────────────────────────────────────

interface CleaningCellProps {
  value: number[];
  cleaning: CleaningConfig;
  onChange: (idx: number, group: number) => void;
}

function CleaningCell({ value, cleaning, onChange }: CleaningCellProps) {
  const slots = Math.max(cleaning.groupsPerTurn, value.length);
  // Incluye grupos ya asignados aunque luego se haya reducido el total
  const lastGroup = Math.max(cleaning.groupCount, ...value);
  const assigned = value.filter(Boolean);

  return (
    <>
      {Array.from({ length: slots }, (_, i) => (
        <select
          key={i}
          className="cleaning-select no-print"
          aria-label="Grupo de limpieza"
          title={
            cleaning.frequency === 'week'
              ? 'El cambio se aplica a toda la semana'
              : 'Elegir grupo de limpieza'
          }
          value={value[i] ?? 0}
          onChange={(e) => onChange(i, Number(e.target.value))}
        >
          <option value={0}>—</option>
          {Array.from({ length: lastGroup }, (_, g) => g + 1).map((g) => (
            <option key={g} value={g} disabled={g !== value[i] && value.includes(g)}>
              Grupo {g}
            </option>
          ))}
        </select>
      ))}
      <span className="cleaning-print-text">
        {assigned.length > 0 ? assigned.map((g) => <span key={g}>Grupo {g}</span>) : '—'}
      </span>
    </>
  );
}
