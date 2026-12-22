import type { Person, RoleConfig, MonthSchedule, ScheduleEvent, Assignment } from './types';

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

export function getEventDates(year: number, month: number, eventDays: number[]): Date[] {
  const result: Date[] = [];
  const days = new Date(year, month, 0).getDate();
  for (let d = 1; d <= days; d++) {
    const dt = new Date(year, month - 1, d);
    if (eventDays.includes(dt.getDay())) result.push(dt);
  }
  return result;
}

/** Número de semana ISO del año (lunes-domingo). */
function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7; // lun=1 … dom=7
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

/**
 * Agrupa eventos por semana ISO y los renumera 1, 2, 3…
 * → Wed 1-Apr y Sun 5-Apr quedan en la misma semana.
 */
export function groupByWeek(events: ScheduleEvent[]): Map<number, ScheduleEvent[]> {
  const byISO = new Map<number, ScheduleEvent[]>();
  for (const ev of events) {
    const w = isoWeek(fromISO(ev.date));
    if (!byISO.has(w)) byISO.set(w, []);
    byISO.get(w)!.push(ev);
  }
  const sortedKeys = Array.from(byISO.keys()).sort((a, b) => a - b);
  const result = new Map<number, ScheduleEvent[]>();
  sortedKeys.forEach((k, i) => result.set(i + 1, byISO.get(k)!));
  return result;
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

export function generateSchedule(
  year: number,
  month: number,
  eventDays: number[],
  roles: RoleConfig[],
  people: Person[]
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
        .sort((a, b) => {
          // Ordenar por: conteo_acumulado / peso_rotación (menor → tiene prioridad)
          const ra = (counts.get(a.id) ?? 0) / a.rotationWeight;
          const rb = (counts.get(b.id) ?? 0) / b.rotationWeight;
          return ra - rb;
        });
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
