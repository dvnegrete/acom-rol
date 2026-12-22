export type RoleType = 'supervisor' | 'assistant' | 'usher';

/**
 * Rol jerárquico de una persona dentro de la congregación.
 * Determina su peso de rotación (mayor jerarquía → rota menos en asignaciones).
 * Las FUNCIONES que puede desempeñar (acomodador, presidente, lector)
 * se configuran por separado en el perfil de cada persona.
 */
export interface PersonRolePreset {
  id: string;
  label: string;
  /** 1 = rota poco · 2 = rota normal · 3 = rota más */
  rotationWeight: number;
}

export const PERSON_ROLES: PersonRolePreset[] = [
  { id: 'PB', label: 'Publicador', rotationWeight: 2 },
  { id: 'PNB', label: 'Publicador No Bautzado', rotationWeight: 1 },
  { id: 'SM', label: 'Siervo ministerial', rotationWeight: 3 },
  { id: 'A', label: 'Anciano', rotationWeight: 1 },
];

export interface Person {
  id: string;
  name: string;
  /** id de PersonRolePreset (jerarquía) */
  role: string;
  /** Funciones que puede desempeñar — se configuran manualmente en el app */
  canBePresidente: boolean;
  canBeLector: boolean;
  canBeUsher: boolean;
  /** Derivado del rol jerárquico, pero puede ajustarse manualmente */
  rotationWeight: number;
  active: boolean;
}

export interface RoleConfig {
  id: string;
  name: string;
  count: number; // 1–10
  type: RoleType;
}

/** Reglas para asignar la limpieza a los grupos, numerados del 1 a groupCount. */
export interface CleaningConfig {
  enabled: boolean;
  /** Cuántos grupos existen en total. */
  groupCount: number;
  /** Cuántos grupos limpian juntos en cada turno. */
  groupsPerTurn: number;
  /** 'event' = cambia cada día de evento · 'week' = los mismos grupos toda la semana */
  frequency: 'event' | 'week';
}

export const DEFAULT_CLEANING: CleaningConfig = {
  enabled: false,
  groupCount: 4,
  groupsPerTurn: 1,
  frequency: 'event',
};

export interface AppConfig {
  eventDays: number[]; // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
  roles: RoleConfig[];
  /** Ausente en configuraciones guardadas antes de existir la limpieza. */
  cleaning?: CleaningConfig;
}

export interface Assignment {
  roleId: string;
  personIds: string[];
}

export interface ScheduleEvent {
  id: string;
  /** Nombre del evento especial. Si existe, la fila no lleva asignaciones. */
  name?: string;
  /** Último día del evento especial, si dura varios ("YYYY-MM-DD"). */
  endDate?: string;
  date: string; // "YYYY-MM-DD"
  cancelled: boolean;
  /** Reunión resaltada con el color de los eventos especiales. */
  highlighted?: boolean;
  cancelMessage: string;
  /** Título del discurso. */
  talkTitle?: string;
  /** Quita (true) o muestra (false) la fila del discurso. Sin definir: solo en fin de semana. */
  talkHidden?: boolean;
  assignments: Assignment[];
  /** Números de grupo asignados a la limpieza (0 = sin asignar). */
  cleaning?: number[];
}

/** Mes que se está viendo en Programación. */
export interface Period {
  year: number;
  month: number; // 1–12
}

export interface MonthSchedule {
  id: string; // "YYYY-MM"
  year: number;
  month: number; // 1–12
  /** Título de la hoja; vacío o ausente = "Programa <año>". */
  title?: string;
  events: ScheduleEvent[];
}
