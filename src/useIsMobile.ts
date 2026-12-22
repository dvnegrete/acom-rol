import { useSyncExternalStore } from 'react';

/* Mismo límite que las tarjetas de responsive.css */
const mobile = window.matchMedia('screen and (max-width: 767px)');

const subscribe = (onChange: () => void) => {
  mobile.addEventListener('change', onChange);
  return () => mobile.removeEventListener('change', onChange);
};

export const useIsMobile = () => useSyncExternalStore(subscribe, () => mobile.matches);
