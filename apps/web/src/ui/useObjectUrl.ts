import { useEffect, useState } from 'react';

interface Pair {
  blob: Blob;
  url: string;
}

/**
 * URL `blob:` de un Blob; se revoca al cambiar de blob y al desmontar.
 * Solo se devuelve la URL que corresponde al blob actual (nunca una ya revocada).
 */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [pair, setPair] = useState<Pair | null>(null);
  useEffect(() => {
    if (!blob) {
      setPair(null);
      return;
    }
    const created = URL.createObjectURL(blob);
    setPair({ blob, url: created });
    return () => URL.revokeObjectURL(created);
  }, [blob]);
  return blob && pair?.blob === blob ? pair.url : null;
}
