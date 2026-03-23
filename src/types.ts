export type RoleType = 'supervisor' | 'assistant' | 'usher';

export interface Person {
  id: string;
  name: string;
  canBeSupervisor: boolean;
  canBeAssistant: boolean;
  canBeUsher: boolean;
  rotationWeight: number; // 1=normal, 2=más frecuente, 3=muy frecuente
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
