import { useState, useEffect, useRef } from 'react';
import type { Person } from '../types';
import { PERSON_ROLES } from '../types';
import { exportBackup, isBackup, parseBackup } from '../backup';
import { personsDB, replaceAll, schedulesDB } from '../db';
import { normalizeText } from '../utils';
import { useIsMobile } from '../useIsMobile';

// ── Helpers ───────────────────────────────────────────────────────────────────

const DEFAULT_ROLE_ID = PERSON_ROLES[0].id;

/** En el celular la lista se muestra por partes. */
const FIRST_PEOPLE = 5;
const MORE_PEOPLE = 10;

type Status = 'active' | 'inactive';

const STATUSES: { id: Status; label: string }[] = [
  { id: 'active', label: 'Activos' },
  { id: 'inactive', label: 'Inactivos' },
];

const hasStatus = (p: Person, status: Status) => p.active === (status === 'active');

function presetById(id: string) {
  return PERSON_ROLES.find((r) => r.id === id) ?? PERSON_ROLES[0];
}

function emptyPerson(): Person {
  const preset = presetById(DEFAULT_ROLE_ID);
  return {
    id: '',
    name: '',
    role: DEFAULT_ROLE_ID,
    canBePresidente: false,
    canBeLector: false,
    canBeUsher: false,
    rotationWeight: preset.rotationWeight,
    active: true,
  };
}

/** Normaliza registros viejos de IndexedDB:
 *  - Asigna rol por defecto si falta
 *  - Migra canBeSupervisor → canBePresidente
 *  - Migra canBeAssistant  → canBeLector
 */
function normalize(p: Person & { canBeSupervisor?: boolean; canBeAssistant?: boolean }): Person {
  return {
    ...p,
    role: p.role ?? DEFAULT_ROLE_ID,
    rotationWeight: p.rotationWeight ?? presetById(p.role ?? DEFAULT_ROLE_ID).rotationWeight,
    canBePresidente: p.canBePresidente ?? p.canBeSupervisor ?? false,
    canBeLector:     p.canBeLector     ?? p.canBeAssistant  ?? false,
    canBeUsher:      p.canBeUsher      ?? false,
  };
}

// ── CSV parsing ───────────────────────────────────────────────────────────────
// Formato: Nombre, Rol jerárquico, Activo
// Las funciones (acomodador/presidente/lector) NO vienen en el CSV;
// el usuario las configura manualmente después de importar.

/** Detecta si el archivo usa coma o punto y coma como separador. */
function detectSeparator(text: string): ',' | ';' {
  const firstDataLine = text.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#')) ?? '';
  const semicolons = (firstDataLine.match(/;/g) ?? []).length;
  const commas    = (firstDataLine.match(/,/g) ?? []).length;
  return semicolons > commas ? ';' : ',';
}

function parseCSVLine(line: string, sep: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuote = false;
  for (const ch of line) {
    if (ch === '"') { inQuote = !inQuote; continue; }
    if (ch === sep && !inQuote) { result.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  result.push(cur.trim());
  return result;
}

/**
 * Mapea el texto de la columna Rol a un id de PERSON_ROLES.
 * Prioridad: 1) exacto por id  2) exacto por etiqueta  3) parcial por etiqueta.
 * Ejemplos válidos: "Anciano", "SM", "PB", "PNB" (insensible a mayúsculas/acentos).
 */
function matchRole(raw: string): string {
  const norm = (s: string) =>
    s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const v = norm(raw);
  if (!v) return DEFAULT_ROLE_ID;

  // 1. Exacto por id (ej. "SM" === "SM", "PNB" === "PNB")
  for (const p of PERSON_ROLES) {
    if (v === norm(p.id)) return p.id;
  }
  // 2. Exacto por etiqueta (ej. "Anciano" === "Anciano")
  for (const p of PERSON_ROLES) {
    if (v === norm(p.label)) return p.id;
  }
  // 3. Parcial: la etiqueta comienza con el valor (para etiquetas compuestas)
  for (const p of PERSON_ROLES) {
    if (norm(p.label).startsWith(v) || v.startsWith(norm(p.id))) return p.id;
  }
  return DEFAULT_ROLE_ID;
}

/** Activo: acepta SI/NO (y variantes comunes). Devuelve false para cualquier otra cosa. */
function parseActive(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  if (v === 'no') return false;
  return ['si', 'sí', '1', 'true', 'yes'].includes(v);
}

interface ImportResult { imported: number; errors: string[]; }

async function importFromCSV(text: string): Promise<ImportResult> {
  // Eliminar BOM UTF-8 que Excel agrega al guardar como CSV
  const clean = text.replace(/^\uFEFF/, '');
  const sep = detectSeparator(clean);
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  let imported = 0;
  const errors: string[] = [];

  for (const line of lines) {
    const cols = parseCSVLine(line, sep);
    const name = cols[0]?.trim();
    if (!name) { errors.push(`Sin nombre: "${line}"`); continue; }

    const roleId = matchRole(cols[1] ?? '');
    const active = cols[2] !== undefined ? parseActive(cols[2]) : true;
    const preset = presetById(roleId);

    // Funciones todas en false — el usuario las configura después
    const person: Person = {
      id: crypto.randomUUID(),
      name,
      role: roleId,
      canBePresidente: false,
      canBeLector: false,
      canBeUsher: false,
      rotationWeight: preset.rotationWeight,
      active,
    };

    await personsDB.put(person);
    imported++;
  }
  return { imported, errors };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function PeoplePage() {
  const [people, setPeople]       = useState<Person[]>([]);
  const [form, setForm]           = useState<Person>(emptyPerson());
  const [editing, setEditing]     = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [filterRole, setFilterRole] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<Status | null>(null);
  const [query, setQuery] = useState('');
  // Solo en el celular: secciones desplegables y cuántas personas se muestran
  const isMobile = useIsMobile();
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [limit, setLimit] = useState(FIRST_PEOPLE);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () =>
    personsDB.getAll().then((list) =>
      setPeople(list.map(normalize).sort((a, b) => a.name.localeCompare(b.name)))
    );

  useEffect(() => { load(); }, []);

  // ── Form ──────────────────────────────────────────────────────────────────

  const setField = <K extends keyof Person>(k: K, v: Person[K]) =>
    setForm((p) => ({ ...p, [k]: v }));

  const applyRole = (roleId: string) => {
    const preset = presetById(roleId);
    setForm((p) => ({ ...p, role: roleId, rotationWeight: preset.rotationWeight }));
  };

  const closeEdit = () => {
    setForm(emptyPerson());
    setEditing(false);
    setFormOpen(false);
  };

  const save = async () => {
    if (!form.name.trim()) return;
    await personsDB.put(editing ? form : { ...form, id: crypto.randomUUID() });
    // Al agregar, el formulario sigue abierto para capturar a la siguiente persona
    if (editing) closeEdit();
    else setForm(emptyPerson());
    load();
  };

  const startEdit = (p: Person) => {
    setForm(normalize(p));
    setEditing(true);
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (id: string) => {
    if (!confirm('¿Eliminar esta persona?')) return;
    await personsDB.delete(id);
    load();
  };

  // ── Filtros ───────────────────────────────────────────────────────────────

  /** Cada cambio de filtro vuelve al principio de la lista. */
  const changeFilters = (next: { role?: string | null; status?: Status | null; query?: string }) => {
    if (next.role !== undefined) setFilterRole(next.role);
    if (next.status !== undefined) setFilterStatus(next.status);
    if (next.query !== undefined) setQuery(next.query);
    setLimit(FIRST_PEOPLE);
  };

  // ── Exportar ──────────────────────────────────────────────────────────────

  const showMsg = (ok: boolean, text: string) => {
    setImportMsg({ ok, text });
    setTimeout(() => setImportMsg(null), 7000);
  };

  const handleExport = async () => {
    try {
      if (await exportBackup()) {
        showMsg(true, '✓ Respaldo listo: incluye personas, configuración y programas guardados');
      }
    } catch {
      showMsg(false, 'No se pudo crear el respaldo.');
    }
  };

  // ── Importar respaldo ─────────────────────────────────────────────────────

  const importBackup = async (text: string) => {
    const backup = parseBackup(text);
    const summary = `${backup.persons.length} persona(s) y ${backup.schedules.length} programa(s)`;
    const [current, schedules] = await Promise.all([personsDB.getAll(), schedulesDB.getAll()]);
    if (
      current.length + schedules.length > 0 &&
      !confirm(
        `El respaldo del ${new Date(backup.exportedAt).toLocaleString('es')} contiene ${summary}.\n\n` +
        `Reemplazará TODO lo que hay en este navegador: ${current.length} persona(s), ` +
        `${schedules.length} programa(s) y la configuración.\n\n¿Continuar?`
      )
    ) return;
    await replaceAll(backup);
    closeEdit();
    changeFilters({ role: null, status: null, query: '' });
    await load();
    showMsg(true, `✓ Respaldo importado: ${summary} y la configuración`);
  };

  // ── CSV import ────────────────────────────────────────────────────────────

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileRef.current) fileRef.current.value = '';
    const content = await file.text();
    if (isBackup(content)) {
      try {
        await importBackup(content);
      } catch (err) {
        showMsg(false, `No se importó nada. ${err instanceof Error ? err.message : ''}`);
      }
      return;
    }
    const result = await importFromCSV(content);
    load();
    const text = `✓ ${result.imported} persona(s) importada(s) — funciones pendientes de configurar` +
      (result.errors.length ? `  ·  ${result.errors.length} error(es)` : '');
    showMsg(result.errors.length === 0, text);
  };

  // ── Inline function toggle ────────────────────────────────────────────────

  const toggleFunction = async (person: Person, field: 'canBeUsher' | 'canBePresidente' | 'canBeLector') => {
    const updated = { ...person, [field]: !person[field] };
    await personsDB.put(updated);
    setPeople((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const noFunctions = (p: Person) => !p.canBeUsher && !p.canBePresidente && !p.canBeLector;
  const search = normalizeText(query);
  const matches = people.filter(
    (p) =>
      (!filterRole || p.role === filterRole) &&
      (!filterStatus || hasStatus(p, filterStatus)) &&
      normalizeText(p.name).includes(search)
  );
  const visiblePeople = isMobile ? matches.slice(0, limit) : matches;
  const hidden = matches.length - visiblePeople.length;

  const formTitle = editing ? 'Editar Persona' : 'Agregar Persona';
  const showImport = !isMobile || importOpen;

  const roleOptions = PERSON_ROLES.map((r, index) => {
    const members = people.filter((p) => p.role === r.id);
    return { ...r, index, count: members.length, pending: members.filter(noFunctions).length };
  }).filter((r) => r.count > 0);

  return (
    <div className="page">
      <h2>Personas</h2>

      {/* ── Formulario ──────────────────────────────────────────────── */}
      <section className="card">
        {isMobile ? (
          <h3 className={formOpen ? '' : 'heading-collapsed'}>
            <button
              className="section-toggle"
              aria-expanded={formOpen}
              onClick={() => setFormOpen(!formOpen)}
            >
              {formTitle}
            </button>
          </h3>
        ) : (
          <h3>{formTitle}</h3>
        )}

        {(!isMobile || formOpen) && (
          <>
            <div className="person-form-grid">
              {/* Nombre */}
              <div className="form-group">
                <label>Nombre completo</label>
                <input
                  value={form.name}
                  onChange={(e) => setField('name', e.target.value)}
                  placeholder="Nombre completo"
                />
              </div>

              {/* Rol jerárquico */}
              <div className="form-group">
                <label>Rol / Jerarquía</label>
                <select value={form.role} onChange={(e) => applyRole(e.target.value)}>
                  {PERSON_ROLES.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
                <span className="field-hint">
                  Rotación: {'●'.repeat(presetById(form.role).rotationWeight)}
                  <span className="rotation-empty">{'●'.repeat(3 - presetById(form.role).rotationWeight)}</span>
                </span>
              </div>

              {/* Funciones */}
              <fieldset className="functions-fieldset">
                <legend>Funciones que puede desempeñar</legend>
                <div className="functions-grid">
                  <label className="fn-check">
                    <input type="checkbox" checked={form.canBeUsher}
                      onChange={(e) => setField('canBeUsher', e.target.checked)} />
                    <span className="chip chip-usher">Acomodador</span>
                  </label>
                  <label className="fn-check">
                    <input type="checkbox" checked={form.canBePresidente}
                      onChange={(e) => setField('canBePresidente', e.target.checked)} />
                    <span className="chip chip-supervisor">Presidente</span>
                  </label>
                  <label className="fn-check">
                    <input type="checkbox" checked={form.canBeLector}
                      onChange={(e) => setField('canBeLector', e.target.checked)} />
                    <span className="chip chip-assistant">Lector</span>
                  </label>
                </div>
              </fieldset>

              {/* Activo */}
              <div className="form-group form-group--center">
                <label className="inline-check">
                  <input type="checkbox" checked={form.active}
                    onChange={(e) => setField('active', e.target.checked)} />
                  Activo
                </label>
              </div>
            </div>

            <div className="form-actions">
              <button className="btn-primary" onClick={save}>
                {editing ? 'Guardar Cambios' : 'Agregar'}
              </button>
              {editing && <button className="btn-secondary" onClick={closeEdit}>Cancelar</button>}
            </div>
          </>
        )}
      </section>

      {/* ── Lista + importar ─────────────────────────────────────────── */}
      <section className="card">
        <div className="card-header-row">
          <h3 style={{ border: 'none', padding: 0, margin: 0 }}>
            {isMobile ? 'Lista' : 'Lista de Personas'} ({people.length})
          </h3>
          <input ref={fileRef} type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json"
            style={{ display: 'none' }} onChange={handleFile} />
          {isMobile && (
            <button
              className="section-toggle section-toggle--small"
              aria-expanded={importOpen}
              onClick={() => setImportOpen(!importOpen)}
            >
              Importar / Exportar
            </button>
          )}
          {showImport && (
            <div className="import-area">
              <button className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                ↑ Importar
              </button>
              <button
                className="btn-secondary btn-sm"
                onClick={handleExport}
                title="Respaldo de personas, configuración y programas para llevarlo a otro navegador"
              >
                ↓ Exportar
              </button>
              <a className="btn-outline btn-sm"
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(
                  '# Columnas: Nombre, Rol, Activo\n' +
                  `# Roles válidos: ${PERSON_ROLES.map(r => `${r.id} (${r.label})`).join(' · ')}\n` +
                  '# Activo: SI o NO\n' +
                  'María García,Anciano,SI\n' +
                  'Juan Pérez,SM,SI\n' +
                  'Carlos López,PB,SI\n' +
                  'Ana Torres,PNB,NO'
                )}`}
                download="personas_ejemplo.csv">
                Ejemplo CSV
              </a>
            </div>
          )}
        </div>

        {showImport && (
          <>
            <p className="hint">
              <strong>Exportar</strong> crea un respaldo con las personas, la configuración y los programas
              guardados. Para llevarlo a otro navegador, envía el archivo (por ejemplo, por WhatsApp) y
              ábrelo allí con <strong>Importar</strong>.
            </p>
            <p className="hint">
              Importar también acepta listas en CSV: <code>Nombre, Rol, Activo</code> — Roles: <code>{PERSON_ROLES.map(r => r.id).join(' · ')}</code> — Activo: <code>SI</code> / <code>NO</code>.
              Las funciones se asignan aquí después de importar.
            </p>
          </>
        )}

        {importMsg && (
          <div className={`import-msg ${importMsg.ok ? '' : 'import-msg--warn'}`}>
            {importMsg.text}
          </div>
        )}

        {/* ── Buscador ── */}
        {people.length > 0 && (
          <input
            type="search"
            className="people-search"
            aria-label="Buscar en la lista de personas"
            placeholder="Buscar por nombre…"
            autoComplete="off"
            value={query}
            onChange={(e) => changeFilters({ query: e.target.value })}
          />
        )}

        {/* ── Filtros por rol y estado ── */}
        {people.length > 0 && (
          <div className="role-filter">
            {isMobile ? (
              <select
                className="role-select"
                aria-label="Filtrar por rol"
                value={filterRole ?? ''}
                onChange={(e) => changeFilters({ role: e.target.value || null })}
              >
                <option value="">Todos los roles ({people.length})</option>
                {roleOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label} ({r.count}){r.pending > 0 && ` · ${r.pending} sin funciones`}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <button
                  className={`filter-pill ${!filterRole && !filterStatus ? 'active' : ''}`}
                  onClick={() => changeFilters({ role: null, status: null })}
                >
                  Todos ({people.length})
                </button>
                {roleOptions.map((r) => (
                  <button
                    key={r.id}
                    className={`filter-pill filter-pill--${r.index} ${filterRole === r.id ? 'active' : ''}`}
                    aria-pressed={filterRole === r.id}
                    onClick={() => changeFilters({ role: filterRole === r.id ? null : r.id })}
                  >
                    {r.label} ({r.count})
                    {r.pending > 0 && <span className="filter-pill-warn">{r.pending} sin funciones</span>}
                  </button>
                ))}
              </>
            )}
            {STATUSES.map(({ id, label }) => (
              <button
                key={id}
                className={`filter-pill filter-pill--status ${filterStatus === id ? 'active' : ''}`}
                aria-pressed={filterStatus === id}
                onClick={() => changeFilters({ status: filterStatus === id ? null : id })}
              >
                {label} ({people.filter((p) => hasStatus(p, id)).length})
              </button>
            ))}
          </div>
        )}

        {people.length === 0 ? (
          <p className="empty" style={{ marginTop: '1rem' }}>No hay personas registradas.</p>
        ) : visiblePeople.length === 0 ? (
          <p className="empty" role="status" style={{ marginTop: '1rem' }}>
            {search
              ? `Nadie coincide con «${query.trim()}»${filterRole || filterStatus ? ' con estos filtros' : ''}.`
              : 'No hay personas con estos filtros.'}
          </p>
        ) : (
          <table className="data-table people-table" style={{ marginTop: '0.5rem' }}>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Jerarquía</th>
                <th className="th-fn">
                  <div className="fn-row">
                    <span className="chip chip-usher">Acom.</span>
                    <span className="chip chip-supervisor">Pres.</span>
                    <span className="chip chip-assistant">Lect.</span>
                  </div>
                </th>
                <th>Rotación</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {visiblePeople.map((p) => {
                const preset = presetById(p.role);
                return (
                  <tr key={p.id} className={[
                    !p.active ? 'row-inactive' : '',
                    noFunctions(p) ? 'row-no-fn' : '',
                  ].join(' ')}>
                    <td className="cell-name">{p.name}</td>
                    <td>
                      <span className={`badge badge-hier-${PERSON_ROLES.findIndex(r => r.id === preset.id)}`}>
                        {preset.label}
                      </span>
                    </td>
                    {/* Funciones editables inline */}
                    <td className="cell-fn-checks">
                      <div className="fn-row">
                        <label className="fn-inline" title="Acomodador" data-label="Acom.">
                          <input type="checkbox" checked={p.canBeUsher}
                            onChange={() => toggleFunction(p, 'canBeUsher')} />
                        </label>
                        <label className="fn-inline" title="Presidente" data-label="Pres.">
                          <input type="checkbox" checked={p.canBePresidente}
                            onChange={() => toggleFunction(p, 'canBePresidente')} />
                        </label>
                        <label className="fn-inline" title="Lector" data-label="Lect.">
                          <input type="checkbox" checked={p.canBeLector}
                            onChange={() => toggleFunction(p, 'canBeLector')} />
                        </label>
                      </div>
                    </td>
                    <td className="cell-rotation">
                      <span className="rot-dots">{'●'.repeat(preset.rotationWeight)}</span>
                      <span className="rotation-empty">{'●'.repeat(3 - preset.rotationWeight)}</span>
                    </td>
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
                );
              })}
            </tbody>
          </table>
        )}

        {isMobile && matches.length > FIRST_PEOPLE && (
          <div className="list-more">
            <span>Se muestran {visiblePeople.length} de {matches.length}</span>
            {hidden > 0 && (
              <button className="btn-secondary" onClick={() => setLimit(limit + MORE_PEOPLE)}>
                Ver {Math.min(hidden, MORE_PEOPLE)} más
              </button>
            )}
            {limit > FIRST_PEOPLE && (
              <button className="btn-secondary" onClick={() => setLimit(FIRST_PEOPLE)}>
                Ver menos
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
