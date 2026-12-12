import { useEffect, useRef } from 'react';

/** Calls onClose once `ms` after `open` becomes true. Cancelled when closed early or unmounted. */
export function useAutoClose(open: boolean, ms: number, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const id = window.setTimeout(() => {
      onCloseRef.current();
    }, ms);
    return () => {
      window.clearTimeout(id);
    };
  }, [open, ms]);
}
