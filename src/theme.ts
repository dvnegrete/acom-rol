import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

/* El script de index.html usa la misma clave para aplicar el tema antes del primer pintado.
   Lleva el nombre de la app porque en GitHub Pages los proyectos comparten almacenamiento. */
const STORAGE_KEY = 'acom-rol-theme';

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const systemTheme = (): Theme => (systemDark.matches ? 'dark' : 'light');

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null; // Almacenamiento bloqueado por el navegador
  }
}

/** Si lo elegido coincide con el sistema no se guarda, para volver a seguirlo. */
function storeTheme(theme: Theme) {
  try {
    if (theme === systemTheme()) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Sin almacenamiento, el tema dura lo que dure la página abierta
  }
}

/** Tema de la pantalla: el del sistema, salvo que la persona elija otro. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => storedTheme() ?? systemTheme());

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const follow = () => setTheme(storedTheme() ?? systemTheme());
    systemDark.addEventListener('change', follow);
    return () => systemDark.removeEventListener('change', follow);
  }, []);

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    setTheme(next);
  };

  return { theme, toggleTheme };
}
