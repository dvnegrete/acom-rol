import type { CleaningConfig, Person, RoleConfig, RoleType, MonthSchedule, ScheduleEvent, Assignment } from './types';

// ── Date helpers ────────────────────────────────────────────────────────────

const SHORT_DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const getMonthName = (m: number) => MONTH_NAMES[m - 1];
export const getDayShort = (d: Date) => SHORT_DAYS[d.getDay()];

export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const fromISO = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** dd/mmm/aa → "04/dic/26" */
export function formatShortDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = getMonthName(d.getMonth() + 1).slice(0, 3).toLowerCase();
  return `${day}/${month}/${String(d.getFullYear()).slice(-2)}`;
}

/** "4 de diciembre" · "4 al 6 de diciembre" · "30 de diciembre al 2 de enero" */
export function formatDateRange(start: string, end?: string): string {
  const from = fromISO(start);
  const to = fromISO(end ?? start);
  const monthOf = (d: Date) => getMonthName(d.getMonth() + 1).toLowerCase();
  const last = `${to.getDate()} de ${monthOf(to)}`;
  if (start === (end ?? start)) return last;
  return from.getMonth() === to.getMonth()
    ? `${from.getDate()} al ${last}`
    : `${from.getDate()} de ${monthOf(from)} al ${last}`;
}

/** Días que hay entre dos fechas ISO. */
export const daysBetween = (from: string, to: string) =>
  Math.round((fromISO(to).getTime() - fromISO(from).getTime()) / 86_400_000);

export function getEventDates(year: number, month: number, eventDays: number[]): Date[] {
  const result: Date[] = [];
  const days = new Date(year, month, 0).getDate();
  for (let d = 1; d <= days; d++) {
    const dt = new Date(year, month - 1, d);
    if (eventDays.includes(dt.getDay())) result.push(dt);
  }
  return result;
}

/** Lunes (YYYY-MM-DD) de la semana lunes-domingo a la que pertenece la fecha. */
export function weekStart(iso: string): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
}

/**
 * Agrupa eventos por semana (lunes-domingo) y las numera 1, 2, 3…
 * → Wed 1-Apr y Sun 5-Apr quedan en la misma semana.
 */
export function groupByWeek(events: ScheduleEvent[]): Map<number, ScheduleEvent[]> {
  const byWeek = new Map<string, ScheduleEvent[]>();
  for (const ev of events) {
    const w = weekStart(ev.date);
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w)!.push(ev);
  }
  return new Map(
    Array.from(byWeek.keys())
      .sort()
      .map((w, i) => [i + 1, byWeek.get(w)!])
  );
}

// ── Text helpers ────────────────────────────────────────────────────────────

/** Minúsculas y sin acentos, para comparar o buscar nombres. */
export const normalizeText = (s: string) =>
  s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ── Schedule generation ──────────────────────────────────────────────────────

export function eligibleFor(person: Person, roleType: string): boolean {
  if (!person.active) return false;
  if (roleType === 'supervisor') return person.canBePresidente;
  if (roleType === 'assistant') return person.canBeLector;
  return person.canBeUsher; // 'usher'
}

/** Sábado o domingo. */
export const isWeekend = (iso: string) => [0, 6].includes(fromISO(iso).getDay());

/** Si la reunión lleva la fila del título del discurso: por defecto, las de fin de semana. */
export const hasTalk = (ev: ScheduleEvent) =>
  !ev.name && !ev.cancelled && !(ev.talkHidden ?? !isWeekend(ev.date));

/** Asignaciones por persona, sin contar los eventos cancelados. */
export function countAssignments(events: ScheduleEvent[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const ev of events) {
    if (ev.cancelled) continue;
    for (const id of ev.assignments.flatMap((a) => a.personIds)) {
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** Participación en los meses anteriores, para dar continuidad a la rotación. */
export interface RotationHistory {
  counts: Map<string, number>;
  /** Última fecha ("YYYY-MM-DD") en que participó cada persona. */
  lastDates: Map<string, string>;
  /** Último turno de limpieza, para seguir con el grupo que toca. */
  lastCleaning?: { date: string; groups: number[] };
  /** Programas de los que sale este historial. */
  schedules: MonthSchedule[];
}

export const EMPTY_HISTORY: RotationHistory = {
  counts: new Map(),
  lastDates: new Map(),
  schedules: [],
};

export function buildHistory(previous: MonthSchedule[]): RotationHistory {
  const events = previous.flatMap((s) => s.events);
  const lastDates = new Map<string, string>();
  let lastCleaning: RotationHistory['lastCleaning'];
  for (const ev of events) {
    if (ev.cancelled) continue;
    const groups = (ev.cleaning ?? []).filter(Boolean);
    if (groups.length > 0 && ev.date > (lastCleaning?.date ?? '')) {
      lastCleaning = { date: ev.date, groups };
    }
    for (const id of ev.assignments.flatMap((a) => a.personIds)) {
      if (id && ev.date > (lastDates.get(id) ?? '')) lastDates.set(id, ev.date);
    }
  }
  return { counts: countAssignments(events), lastDates, lastCleaning, schedules: previous };
}

/** Fechas de una persona en un mes, de la más reciente a la más antigua. */
export interface MonthHistory {
  id: string;
  title: string;
  /** false = ese mes no tiene programa. */
  saved: boolean;
  /** `type` falta si el puesto ya no existe en la configuración. */
  items: { date: string; roles: { name: string; type?: RoleType }[] }[];
}

/** Asignaciones de una persona en el programa actual y en los `monthsBack` meses anteriores. */
export function personHistory(
  personId: string,
  current: MonthSchedule,
  previous: MonthSchedule[],
  roles: RoleConfig[],
  monthsBack: number
): MonthHistory[] {
  return Array.from({ length: monthsBack + 1 }, (_, back) => {
    const first = new Date(current.year, current.month - 1 - back, 1);
    const id = toISO(first).slice(0, 7);
    const schedule = back === 0 ? current : previous.find((s) => s.id === id);

    const byDate = new Map<string, MonthHistory['items'][number]['roles']>();
    for (const ev of schedule?.events ?? []) {
      if (ev.cancelled) continue;
      for (const { roleId, personIds } of ev.assignments) {
        if (!personIds.includes(personId)) continue;
        const role = roles.find((r) => r.id === roleId);
        byDate.set(ev.date, [
          ...(byDate.get(ev.date) ?? []),
          { name: role?.name ?? 'Puesto eliminado', type: role?.type },
        ]);
      }
    }
    return {
      id,
      title: `${getMonthName(first.getMonth() + 1)} ${first.getFullYear()}`,
      saved: schedule !== undefined,
      items: Array.from(byDate, ([date, dateRoles]) => ({ date, roles: dateRoles }))
        .sort((a, b) => b.date.localeCompare(a.date)),
    };
  });
}

/**
 * Orden de prioridad para asignar: primero quien menos ha participado este mes
 * (según su peso de rotación). Los empates se resuelven con los meses anteriores.
 * El historial solo desempata para que alguien recién agregado no acapare el mes.
 */
export function compareRotation(counts: Map<string, number>, history: RotationHistory) {
  const ratio = (c: Map<string, number>, p: Person) => (c.get(p.id) ?? 0) / p.rotationWeight;
  return (a: Person, b: Person) =>
    ratio(counts, a) - ratio(counts, b) ||
    ratio(history.counts, a) - ratio(history.counts, b) ||
    (history.lastDates.get(a.id) ?? '').localeCompare(history.lastDates.get(b.id) ?? '');
}

/** Asigna los grupos de limpieza en orden, continuando desde el último turno anterior. */
export function assignCleaning(
  events: ScheduleEvent[],
  { groupCount, groupsPerTurn, frequency }: CleaningConfig,
  last: RotationHistory['lastCleaning']
): ScheduleEvent[] {
  const turnOf = (date: string) => (frequency === 'week' ? weekStart(date) : date);
  const turns = new Map<string, number[]>();
  // Una semana repartida entre dos meses conserva sus grupos
  if (last && frequency === 'week') turns.set(turnOf(last.date), last.groups);

  let previous = last?.groups.at(-1) ?? 0;
  for (const ev of events) {
    // Los días cancelados y los eventos especiales no gastan turno
    if (ev.cancelled || ev.name || turns.has(turnOf(ev.date))) continue;
    const groups = Array.from({ length: groupsPerTurn }, (_, i) => ((previous + i) % groupCount) + 1);
    turns.set(turnOf(ev.date), groups);
    previous = groups[groups.length - 1];
  }
  return events.map((ev) => (ev.name ? ev : { ...ev, cleaning: turns.get(turnOf(ev.date)) ?? [] }));
}

export function generateSchedule(
  year: number,
  month: number,
  eventDays: number[],
  roles: RoleConfig[],
  people: Person[],
  history: RotationHistory
): MonthSchedule {
  const dates = getEventDates(year, month, eventDays);
  // Contadores de asignaciones acumuladas por persona
  const counts = new Map<string, number>();
  people.forEach((p) => counts.set(p.id, 0));

  const events: ScheduleEvent[] = dates.map((date, idx) => {
    const taken = new Set<string>();
    const assignments: Assignment[] = roles.map((role) => {
      const pool = people
        .filter((p) => eligibleFor(p, role.type) && !taken.has(p.id))
        .sort(compareRotation(counts, history));
      const selected = pool.slice(0, role.count).map((p) => p.id);
      selected.forEach((id) => {
        taken.add(id);
        counts.set(id, (counts.get(id) ?? 0) + 1);
      });
      return { roleId: role.id, personIds: selected };
    });

    return {
      id: `ev-${year}-${String(month).padStart(2, '0')}-${idx}`,
      date: toISO(date),
      cancelled: false,
      cancelMessage: '',
      assignments,
    };
  });

  return {
    id: `${year}-${String(month).padStart(2, '0')}`,
    year,
    month,
    events,
  };
}
