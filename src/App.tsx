import { useEffect, useState } from 'react';
import ConfigPage from './pages/ConfigPage';
import PeoplePage from './pages/PeoplePage';
import SchedulePage from './pages/SchedulePage';
import type { Period } from './types';
import { useTheme } from './theme';
import './App.css';
import './responsive.css';

type Tab = 'schedule' | 'people' | 'config';

const TABS: { id: Tab; label: string }[] = [
  { id: 'schedule', label: 'Programación' },
  { id: 'people', label: 'Personas' },
  { id: 'config', label: 'Configuración' },
];

const SUN_ICON =
  'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4';
const MOON_ICON = 'M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z';

export default function App() {
  const [tab, setTab] = useState<Tab>('schedule');
  const [dirty, setDirty] = useState(false);
  // Vive aquí para volver al mismo mes después de pasar por otra pestaña
  const [period, setPeriod] = useState<Period>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const { theme, toggleTheme } = useTheme();
  const themeLabel = theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';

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
          <button
            type="button"
            className="theme-toggle"
            title={themeLabel}
            aria-label={themeLabel}
            onClick={toggleTheme}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d={theme === 'dark' ? SUN_ICON : MOON_ICON} />
            </svg>
          </button>
        </div>
      </header>

      <main className="app-main">
        {tab === 'schedule' && (
          <SchedulePage period={period} onPeriodChange={setPeriod} onDirtyChange={setDirty} />
        )}
        {tab === 'people' && <PeoplePage />}
        {tab === 'config' && <ConfigPage />}
      </main>
    </div>
  );
}
