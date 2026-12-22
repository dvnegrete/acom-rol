import { useState, useEffect } from 'react';
import type { AppConfig, CleaningConfig, RoleConfig, RoleType } from '../types';
import { DEFAULT_CLEANING } from '../types';
import { configDB } from '../db';

const DEFAULT_CONFIG: AppConfig = {
  eventDays: [0, 3], // Domingo y Miércoles
  roles: [
    { id: 'puerta', name: 'Acomodadores Puerta', count: 2, type: 'usher' },
    { id: 'internos', name: 'Acomodadores Internos', count: 3, type: 'usher' },
    { id: 'encargado', name: 'Presidente', count: 1, type: 'supervisor' },
    { id: 'auxiliar', name: 'Lector', count: 1, type: 'assistant' },
  ],
};

const DAY_LABELS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const ROLE_LABELS: Record<RoleType, string> = {
  usher: 'Acomodador',
  supervisor: 'Presidente',
  assistant: 'Lector',
};

const MAX_GROUPS = 50;

const clamp = (value: number, max: number) => Math.min(Math.max(Math.trunc(value) || 1, 1), max);

/** Describe con palabras cómo quedarían los primeros turnos de limpieza. */
function cleaningExample({ groupCount, groupsPerTurn, frequency }: CleaningConfig): string {
  const turns = [0, 1, 2].map((turn) => {
    const groups = Array.from(
      { length: groupsPerTurn },
      (_, i) => ((turn * groupsPerTurn + i) % groupCount) + 1
    );
    const unit = frequency === 'week' ? 'semana' : 'día';
    return `${turn + 1}.${frequency === 'week' ? 'ª' : 'er'} ${unit}: ${groups.map((g) => `Grupo ${g}`).join(' y ')}`
      .replace('2.er', '2.º');
  });
  return turns.join(' · ');
}

const emptyRole = (): Partial<RoleConfig> => ({ name: '', count: 2, type: 'usher' });

export default function ConfigPage() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [saved, setSaved] = useState(false);
  const [newRole, setNewRole] = useState<Partial<RoleConfig>>(emptyRole());
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    configDB.get().then((c) => {
      if (!c) return;
      // Migrar nombres viejos guardados en IndexedDB
      const migrated: AppConfig = {
        ...c,
        roles: c.roles.map((r) => ({
          ...r,
          name: r.name === 'Encargado' ? 'Presidente' : r.name === 'Auxiliar' ? 'Lector' : r.name,
        })),
      };
      setConfig(migrated);
    });
  }, []);

  const toggleDay = (day: number) =>
    setConfig((prev) => ({
      ...prev,
      eventDays: prev.eventDays.includes(day)
        ? prev.eventDays.filter((d) => d !== day)
        : [...prev.eventDays, day].sort((a, b) => a - b),
    }));

  const addRole = () => {
    if (!newRole.name?.trim()) return;
    const role: RoleConfig = {
      id: crypto.randomUUID(),
      name: newRole.name.trim(),
      count: newRole.count ?? 1,
      type: (newRole.type as RoleType) ?? 'usher',
    };
    setConfig((prev) => ({ ...prev, roles: [...prev.roles, role] }));
    setNewRole(emptyRole());
  };

  const removeRole = (id: string) =>
    setConfig((prev) => ({ ...prev, roles: prev.roles.filter((r) => r.id !== id) }));

  const updateRole = (id: string, field: keyof RoleConfig, value: string | number) =>
    setConfig((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    }));

  const cleaning = config.cleaning ?? DEFAULT_CLEANING;

  const updateCleaning = (changes: Partial<CleaningConfig>) => {
    const next = { ...cleaning, ...changes };
    next.groupCount = clamp(next.groupCount, MAX_GROUPS);
    next.groupsPerTurn = clamp(next.groupsPerTurn, next.groupCount);
    setConfig((prev) => ({ ...prev, cleaning: next }));
  };

  const save = async () => {
    await configDB.put(config);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="page">
      <h2>Configuración</h2>

      {/* Días de evento */}
      <section className="card">
        <h3>Días de Evento</h3>
        <p className="hint">Selecciona los días de la semana en que se realizan los eventos.</p>
        <div className="day-checkboxes">
          {DAY_LABELS.map((label, idx) => (
            <label key={idx} className="day-check">
              <input
                type="checkbox"
                checked={config.eventDays.includes(idx)}
                onChange={() => toggleDay(idx)}
              />
              {label}
            </label>
          ))}
        </div>
      </section>

      {/* Roles */}
      <section className="card">
        <h3>Roles / Puestos</h3>
        <p className="hint">
          Si el nombre de un puesto de acomodador incluye «puerta» o «micrófono», esa indicación
          aparece junto a la persona en el programa.
        </p>

        <table className="data-table roles-table">
          <thead>
            <tr>
              <th>Nombre del Puesto</th>
              <th>Tipo</th>
              <th>Personas</th>
              <th className="no-print">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {config.roles.map((role) => (
              <tr key={role.id}>
                {editingId === role.id ? (
                  <>
                    <td>
                      <input
                        value={role.name}
                        onChange={(e) => updateRole(role.id, 'name', e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        value={role.type}
                        onChange={(e) => updateRole(role.id, 'type', e.target.value)}
                      >
                        <option value="usher">Acomodador</option>
                        <option value="supervisor">Presidente</option>
                        <option value="assistant">Lector</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={role.count}
                        style={{ width: 64 }}
                        onChange={(e) => updateRole(role.id, 'count', Number(e.target.value))}
                      />
                    </td>
                    <td>
                      <button className="btn-sm btn-primary" onClick={() => setEditingId(null)}>
                        Listo
                      </button>
                    </td>
                  </>
                ) : (
                  <>
                    <td>{role.name}</td>
                    <td>
                      <span className={`badge badge-${role.type}`}>{ROLE_LABELS[role.type]}</span>
                    </td>
                    <td>{role.count}</td>
                    <td>
                      <button className="btn-sm btn-secondary" onClick={() => setEditingId(role.id)}>
                        Editar
                      </button>
                      <button className="btn-sm btn-danger" onClick={() => removeRole(role.id)}>
                        Eliminar
                      </button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Agregar puesto */}
        <div className="add-role-form">
          <h4>Agregar Puesto</h4>
          <div className="form-row">
            <input
              placeholder="Nombre del puesto"
              value={newRole.name ?? ''}
              onChange={(e) => setNewRole((p) => ({ ...p, name: e.target.value }))}
            />
            <select
              value={newRole.type ?? 'usher'}
              onChange={(e) => setNewRole((p) => ({ ...p, type: e.target.value as RoleType }))}
            >
              <option value="usher">Acomodador</option>
              <option value="supervisor">Presidente</option>
              <option value="assistant">Lector</option>
            </select>
            <input
              type="number"
              min={1}
              max={10}
              value={newRole.count ?? 2}
              style={{ width: 70 }}
              onChange={(e) => setNewRole((p) => ({ ...p, count: Number(e.target.value) }))}
            />
            <button className="btn-primary" onClick={addRole}>
              Agregar
            </button>
          </div>
        </div>
      </section>

      {/* Limpieza */}
      <section className="card">
        <h3>Limpieza por grupos</h3>
        <p className="hint">
          Agrega la columna «Limpieza» al programa e indica qué grupo limpia cada día. Los grupos
          se turnan en orden: Grupo 1, Grupo 2, Grupo 3…
        </p>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={cleaning.enabled}
            onChange={(e) => updateCleaning({ enabled: e.target.checked })}
          />
          Incluir la columna Limpieza en el programa
        </label>

        {cleaning.enabled && (
          <div className="cleaning-options">
            <div className="form-group">
              <label htmlFor="cleaning-count">¿Cuántos grupos hay en total?</label>
              <input
                id="cleaning-count"
                type="number"
                min={1}
                max={MAX_GROUPS}
                value={cleaning.groupCount}
                onChange={(e) => updateCleaning({ groupCount: Number(e.target.value) })}
              />
            </div>
            <div className="form-group">
              <label htmlFor="cleaning-per-turn">¿Cuántos grupos limpian juntos?</label>
              <input
                id="cleaning-per-turn"
                type="number"
                min={1}
                max={cleaning.groupCount}
                value={cleaning.groupsPerTurn}
                onChange={(e) => updateCleaning({ groupsPerTurn: Number(e.target.value) })}
              />
            </div>
            <fieldset className="cleaning-frequency">
              <legend>¿Cada cuándo cambia el turno?</legend>
              <label className="inline-check">
                <input
                  type="radio"
                  name="cleaning-frequency"
                  checked={cleaning.frequency === 'event'}
                  onChange={() => updateCleaning({ frequency: 'event' })}
                />
                Cada día de evento
              </label>
              <label className="inline-check">
                <input
                  type="radio"
                  name="cleaning-frequency"
                  checked={cleaning.frequency === 'week'}
                  onChange={() => updateCleaning({ frequency: 'week' })}
                />
                Cada semana (el mismo turno limpia todos los días de esa semana)
              </label>
            </fieldset>
            <p className="cleaning-example">
              <strong>Ejemplo:</strong> {cleaningExample(cleaning)}
            </p>
          </div>
        )}
      </section>

      <div className="actions">
        <button className="btn-primary btn-lg" onClick={save}>
          {saved ? '✓ Guardado' : 'Guardar Configuración'}
        </button>
      </div>
    </div>
  );
}
