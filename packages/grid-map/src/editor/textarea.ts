/** Grows the textarea with its content, up to `maxHeight` pixels. */
export const syncTextareaHeight = (el: HTMLTextAreaElement | null, maxHeight: number) => {
  if (el == null) return;
  el.style.height = 'auto';
  const borderY = el.offsetHeight - el.clientHeight;
  el.style.height = `${Math.min(el.scrollHeight + borderY, maxHeight)}px`;
};
