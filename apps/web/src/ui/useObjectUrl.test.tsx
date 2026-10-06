import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useObjectUrl } from './useObjectUrl';

let counter = 0;
beforeEach(() => {
  counter = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++counter}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe('useObjectUrl', () => {
  it('crea la URL y la revoca al cambiar de blob y al desmontar', () => {
    const first = new Blob(['a']);
    const { result, rerender, unmount } = renderHook(({ blob }: { blob: Blob | null }) => useObjectUrl(blob), {
      initialProps: { blob: first as Blob | null },
    });
    expect(result.current).toBe('blob:test/1');
    rerender({ blob: new Blob(['b']) });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
    expect(result.current).toBe('blob:test/2');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/2');
  });
  it('al cambiar de blob nunca devuelve la URL ya revocada', () => {
    const seen: (string | null)[] = [];
    const { rerender } = renderHook(
      ({ blob }: { blob: Blob | null }) => {
        const url = useObjectUrl(blob);
        seen.push(url);
        return url;
      },
      { initialProps: { blob: new Blob(['a']) as Blob | null } },
    );
    seen.length = 0;
    rerender({ blob: new Blob(['b']) });
    expect(seen).not.toContain('blob:test/1');
    expect(seen.at(-1)).toBe('blob:test/2');
  });
  it('sin blob no crea nada', () => {
    const { result } = renderHook(() => useObjectUrl(null));
    expect(result.current).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
