export type RoleType = 'supervisor' | 'assistant' | 'usher';

/**
 * Rol jerárquico de una persona dentro de la congregación.
 * Determina su peso de rotación (mayor jerarquía → rota menos en asignaciones).
 * Las FUNCIONES que puede desempeñar (acomodador, encargado, auxiliar)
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
  canBeSupervisor: boolean;
  canBeAssistant: boolean;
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

export interface AppConfig {
  eventDays: number[]; // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
  roles: RoleConfig[];
}

export interface Assignment {
  roleId: string;
  personIds: string[];
}

export interface ScheduleEvent {
  id: string;
  date: string; // "YYYY-MM-DD"
  cancelled: boolean;
  cancelMessage: string;
  assignments: Assignment[];
}

export interface MonthSchedule {
  id: string; // "YYYY-MM"
  year: number;
  month: number; // 1–12
  events: ScheduleEvent[];
}
