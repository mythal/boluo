import { type RefObject, useLayoutEffect, useState } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

export interface UseElementSizeOptions {
  box?: 'client' | 'offset';
  enabled?: boolean;
  initialSize?: ElementSize;
}

export function useElementSize(
  ref: RefObject<HTMLElement | null>,
  options: UseElementSizeOptions & { initialSize: ElementSize },
): ElementSize;
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
  options?: UseElementSizeOptions,
): ElementSize | null;
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
  options?: UseElementSizeOptions,
): ElementSize | null {
  const box = options?.box ?? 'client';
  const enabled = options?.enabled ?? true;
  const [size, setSize] = useState<ElementSize | null>(options?.initialSize ?? null);

  useLayoutEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;

    const measure = () => {
      const width = box === 'offset' ? el.offsetWidth : el.clientWidth;
      const height = box === 'offset' ? el.offsetHeight : el.clientHeight;
      setSize((prev) =>
        prev != null && prev.width === width && prev.height === height ? prev : { width, height },
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [box, enabled, ref]);

  return size;
}
