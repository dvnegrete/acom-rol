import { useEffect } from 'react';
import type { RefObject } from 'react';

/** Avisa cuando se toca o se hace clic fuera del elemento. */
export function usePointerOutside(ref: RefObject<HTMLElement | null>, onOutside: () => void) {
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [ref, onOutside]);
}
