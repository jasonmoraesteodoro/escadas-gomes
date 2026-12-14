import { useEffect, useState } from 'react';
export const development = import.meta.env.VITE_ISOLATED_PREVIEW === 'true';
export const preview = import.meta.env.MODE === 'demo';
const prefix = 'escadas.dev.v1.';
export function usePreviewState<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => {
    if (preview)
      try {
        const saved = localStorage.getItem(prefix + key);
        if (saved) return JSON.parse(saved) as T;
      } catch {
        console.warn('Dados locais indisponíveis');
      }
    return initial;
  });
  useEffect(() => {
    if (preview)
      try {
        localStorage.setItem(prefix + key, JSON.stringify(value));
      } catch {
        window.dispatchEvent(new Event('preview-storage-error'));
      }
  }, [key, value]);
  return [value, set] as const;
}
export function resetPreview() {
  if (
    !preview ||
    !confirm('Apagar os testes deste navegador e restaurar os exemplos?')
  )
    return;
  for (const key of Object.keys(localStorage))
    if (key.startsWith(prefix)) localStorage.removeItem(key);
  location.reload();
}
