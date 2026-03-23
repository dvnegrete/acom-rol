import { useState, useEffect } from 'react';
import type { AppConfig, RoleConfig, RoleType } from '../types';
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

        <table className="data-table">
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

      <div className="actions">
        <button className="btn-primary btn-lg" onClick={save}>
          {saved ? '✓ Guardado' : 'Guardar Configuración'}
        </button>
      </div>
    </div>
  );
}
