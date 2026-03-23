import { useState } from 'react';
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
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="app-main">
        {tab === 'schedule' && <SchedulePage />}
        {tab === 'people' && <PeoplePage />}
        {tab === 'config' && <ConfigPage />}
      </main>
    </div>
  );
}
