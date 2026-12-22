import { useState } from 'react';
import type { CSSProperties } from 'react';

interface NumberInputProps {
  id?: string;
  value: number;
  min: number;
  max: number;
  style?: CSSProperties;
  'aria-label'?: string;
  /** Solo recibe enteros dentro del rango. */
  onChange: (value: number) => void;
}

/**
 * Campo numérico que se puede vaciar mientras se escribe.
 * El texto solo se corrige al salir; vacío, recupera el valor que tenía antes de editarlo.
 */
export default function NumberInput({ value, min, max, onChange, ...rest }: NumberInputProps) {
  /** Lo que se está escribiendo y el valor previo; null cuando nadie edita el campo. */
  const [draft, setDraft] = useState<{ text: string; previous: number } | null>(null);

  const edit = (text: string) => {
    const previous = draft?.previous ?? value;
    setDraft({ text, previous });
    onChange(text === '' ? previous : Math.min(Math.max(Math.trunc(Number(text)), min), max));
  };

  return (
    <input
      {...rest}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft?.text ?? value}
      onChange={(e) => edit(e.target.value)}
      onBlur={() => setDraft(null)}
    />
  );
}
