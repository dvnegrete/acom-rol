import type { AppConfig, MonthSchedule, Person } from './types';
import { configDB, personsDB, schedulesDB } from './db';
import { toISO } from './utils';

/** Copia completa de la base de datos, para llevarla a otro navegador. */
export interface Backup {
  app: 'acom-rol';
  version: number;
  exportedAt: string;
  persons: Person[];
  config: AppConfig | null;
  schedules: MonthSchedule[];
}

const VERSION = 1;

/**
 * Comparte el respaldo (celular) o lo descarga (computadora).
 * Es JSON con extensión .txt: los navegadores no permiten compartir .json.
 * Devuelve false si se canceló el menú de compartir.
 */
export async function exportBackup(): Promise<boolean> {
  const [persons, config, schedules] = await Promise.all([
    personsDB.getAll(),
    configDB.get(),
    schedulesDB.getAll(),
  ]);
  const now = new Date();
  const backup: Backup = {
    app: 'acom-rol',
    version: VERSION,
    exportedAt: now.toISOString(),
    persons,
    config,
    schedules,
  };
  const file = new File([JSON.stringify(backup)], `acomrol-respaldo-${toISO(now)}.txt`, {
    type: 'text/plain',
  });

  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // Si el sistema no pudo compartirlo, se descarga
    }
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Un respaldo es JSON; cualquier otro texto se trata como CSV. */
export const isBackup = (text: string) => text.replace(/^\uFEFF/, '').trimStart().startsWith('{');

const isPerson = (p: Person) => typeof p?.id === 'string' && typeof p.name === 'string';

const isConfig = (c: AppConfig | null) =>
  c === null || (Array.isArray(c?.eventDays) && Array.isArray(c.roles));

const isSchedule = (s: MonthSchedule) =>
  typeof s?.id === 'string' &&
  Array.isArray(s.events) &&
  s.events.every(
    (ev) =>
      typeof ev?.id === 'string' &&
      typeof ev.date === 'string' &&
      Array.isArray(ev.assignments) &&
      ev.assignments.every((a) => Array.isArray(a?.personIds))
  );

/** Lee y valida un respaldo. Lanza un Error con el motivo si no sirve. */
export function parseBackup(text: string): Backup {
  let data: Backup;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('El archivo está dañado o incompleto.');
  }
  if (data.app !== 'acom-rol') throw new Error('El archivo no es un respaldo de AcomRol.');
  if (data.version > VERSION) {
    throw new Error('El respaldo es de una versión más nueva de AcomRol. Actualiza la página.');
  }
  if (
    !Array.isArray(data.persons) || !data.persons.every(isPerson) ||
    !isConfig(data.config) ||
    !Array.isArray(data.schedules) || !data.schedules.every(isSchedule)
  ) {
    throw new Error('El respaldo está dañado o incompleto.');
  }
  return data;
}
