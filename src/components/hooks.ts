import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const media = (query: string) => ({
  subscribe: (notify: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', notify);
    return () => m.removeEventListener('change', notify);
  },
  read: () => window.matchMedia(query).matches,
});

const calm = media('(prefers-reduced-motion: reduce)');

export const useReducedMotion = (): boolean => useSyncExternalStore(calm.subscribe, calm.read);

/** Tablets and phones: the scene is stacked, and Send moves to the bottom of the screen. */
const narrow = media('(max-width: 1179.98px)');

export const useNarrow = (): boolean => useSyncExternalStore(narrow.subscribe, narrow.read);

/** Phones read the ticket first, then look at the scene. */
const phone = media('(max-width: 719.98px)');

export const usePhone = (): boolean => useSyncExternalStore(phone.subscribe, phone.read);

/** Copy text, with a short-lived confirmation. Falls back when the clipboard is blocked. */
export function useCopy(): [copied: 'no' | 'yes' | 'failed', copy: (text: string) => void] {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = (text: string) => {
    const finish = (ok: boolean) => {
      setCopied(ok ? 'yes' : 'failed');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied('no'), 2200);
    };
    const old = (): boolean => {
      const box = document.createElement('textarea');
      box.value = text;
      box.style.cssText = 'position:fixed;opacity:0';
      document.body.append(box);
      box.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      box.remove();
      return ok;
    };
    const modern = navigator.clipboard?.writeText(text);
    if (modern) modern.then(() => finish(true), () => finish(old()));
    else finish(old());
  };
  return [copied, copy];
}
