import { useEffect, useRef } from 'react';

// Native details handles keyboard activation. Return focus on Escape or selection,
// but allow outside clicks and tabbing to move focus to their intended target.
export function useDisclosure() {
  const ref = useRef<HTMLDetailsElement>(null);
  function close() {
    const menu = ref.current;
    if (!menu?.open || menu.querySelector('dialog[open]')) return;
    menu.open = false;
    menu.querySelector('summary')?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const menu = ref.current;
    function dismiss(event: Event) {
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return { ref, close };
}
