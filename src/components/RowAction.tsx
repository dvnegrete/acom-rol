/** Trazos de 24×24 para los botones de la tabla del programa. */
const ICONS = {
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  cancel: 'M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.8 12.8',
  restore: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  talk: 'M4 5h16v11H11l-5 4v-4H4zM12 8v5M9.5 10.5h5',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8 3v4M16 3v4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
};

export type RowActionIcon = keyof typeof ICONS;

export function Icon({ name }: { name: RowActionIcon }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

interface RowActionProps {
  icon: RowActionIcon;
  /** Explica qué hace el botón; se muestra al pasar el cursor. */
  label: string;
  /** Para acciones que se activan y desactivan. */
  pressed?: boolean;
  onClick: () => void;
}

export default function RowAction({ icon, label, pressed, onClick }: RowActionProps) {
  return (
    <button
      className={`row-action row-action--${icon}`}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}
