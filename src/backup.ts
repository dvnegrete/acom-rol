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
