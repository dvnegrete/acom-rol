import { useEffect, useState } from 'react';
import ConfigPage from './pages/ConfigPage';
import PeoplePage from './pages/PeoplePage';
import SchedulePage from './pages/SchedulePage';
import './App.css';

type Tab = 'schedule' | 'people' | 'config';

const TABS: { id: Tab; label: string }[] = [
  { id: 'schedule', label: 'Programación' },
  { id: 'people', label: 'Personas' },
  { id: 'config', label: 'Configuración' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('schedule');
  const [dirty, setDirty] = useState(false);

  // Aviso del navegador al recargar o cerrar con cambios sin guardar
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const changeTab = (next: Tab) => {
    if (next === tab) return;
    if (dirty && !confirm('Hay cambios sin guardar en el programa. ¿Salir y perderlos?')) return;
    setTab(next);
  };

  return (
    <div className="app">
      <header className="app-header no-print">
        <div className="header-inner">
          <span className="app-logo">
            Acom<strong>Rol</strong>
          </span>
          <nav className="app-nav">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={tab === t.id ? 'active' : ''}
                onClick={() => changeTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="app-main">
        {tab === 'schedule' && <SchedulePage onDirtyChange={setDirty} />}
        {tab === 'people' && <PeoplePage />}
        {tab === 'config' && <ConfigPage />}
      </main>
    </div>
  );
}
