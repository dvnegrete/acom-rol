import { useState, useEffect } from 'react';
import type { Person } from '../types';
import { personsDB } from '../db';

const emptyPerson = (): Person => ({
  id: '',
  name: '',
  canBeSupervisor: false,
  canBeAssistant: false,
  canBeUsher: true,
  rotationWeight: 1,
  active: true,
});

const ROTATION_LABELS: Record<number, string> = {
  1: 'Normal',
  2: 'Alta',
  3: 'Muy alta',
};

export default function PeoplePage() {
  const [people, setPeople] = useState<Person[]>([]);
  const [form, setForm] = useState<Person>(emptyPerson());
  const [editing, setEditing] = useState(false);

  const load = () =>
    personsDB
      .getAll()
      .then((list) => setPeople(list.sort((a, b) => a.name.localeCompare(b.name))));

  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!form.name.trim()) return;
    const person: Person = editing ? form : { ...form, id: crypto.randomUUID() };
    await personsDB.put(person);
    setForm(emptyPerson());
    setEditing(false);
    load();
  };

  const startEdit = (p: Person) => {
    setForm(p);
    setEditing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancel = () => {
    setForm(emptyPerson());
    setEditing(false);
  };

  const remove = async (id: string) => {
    if (!confirm('¿Eliminar esta persona?')) return;
    await personsDB.delete(id);
    load();
  };

  const set = <K extends keyof Person>(field: K, value: Person[K]) =>
    setForm((p) => ({ ...p, [field]: value }));

  return (
    <div className="page">
      <h2>Personas</h2>

      {/* Formulario */}
      <section className="card">
        <h3>{editing ? 'Editar Persona' : 'Agregar Persona'}</h3>
        <div className="form-grid">
          <div className="form-group">
            <label>Nombre completo</label>
            <input
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Nombre completo"
            />
          </div>
          <div className="form-group">
            <label>Frecuencia de rotación</label>
            <select
              value={form.rotationWeight}
              onChange={(e) => set('rotationWeight', Number(e.target.value))}
            >
              <option value={1}>Normal</option>
              <option value={2}>Más frecuente</option>
              <option value={3}>Muy frecuente</option>
            </select>
          </div>
          <div className="form-checkboxes">
            <label>
              <input
                type="checkbox"
                checked={form.canBeUsher}
                onChange={(e) => set('canBeUsher', e.target.checked)}
              />
              Puede ser Acomodador
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.canBeSupervisor}
                onChange={(e) => set('canBeSupervisor', e.target.checked)}
              />
              Puede ser Encargado
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.canBeAssistant}
                onChange={(e) => set('canBeAssistant', e.target.checked)}
              />
              Puede ser Auxiliar
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => set('active', e.target.checked)}
              />
              Activo
            </label>
          </div>
        </div>
        <div className="form-actions">
          <button className="btn-primary" onClick={save}>
            {editing ? 'Guardar Cambios' : 'Agregar'}
          </button>
          {editing && (
            <button className="btn-secondary" onClick={cancel}>
              Cancelar
            </button>
          )}
        </div>
      </section>

      {/* Lista */}
      <section className="card">
        <h3>Lista de Personas ({people.length})</h3>
        {people.length === 0 ? (
          <p className="empty">No hay personas registradas.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Acomodador</th>
                <th>Encargado</th>
                <th>Auxiliar</th>
                <th>Rotación</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id} className={!p.active ? 'row-inactive' : ''}>
                  <td className="cell-name">{p.name}</td>
                  <td className="cell-check">{p.canBeUsher ? '✓' : '—'}</td>
                  <td className="cell-check">{p.canBeSupervisor ? '✓' : '—'}</td>
                  <td className="cell-check">{p.canBeAssistant ? '✓' : '—'}</td>
                  <td>{ROTATION_LABELS[p.rotationWeight] ?? 'Normal'}</td>
                  <td>
                    <span className={`badge ${p.active ? 'badge-active' : 'badge-inactive'}`}>
                      {p.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td>
                    <button className="btn-sm btn-secondary" onClick={() => startEdit(p)}>
                      Editar
                    </button>
                    <button className="btn-sm btn-danger" onClick={() => remove(p.id)}>
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
