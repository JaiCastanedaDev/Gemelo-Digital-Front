import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from './downloadBlob';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('downloadBlob', () => {
  it('dispara la descarga con el nombre dado y revoca la URL después', () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:test/1');
    URL.revokeObjectURL = vi.fn();
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    downloadBlob(new Blob(['x']), 'salud-estructural_2026-09-06_2026-10-06.pdf');
    expect(clicks[0]?.download).toBe('salud-estructural_2026-09-06_2026-10-06.pdf');
    expect(clicks[0]?.href).toBe('blob:test/1');
    expect(document.querySelector('a[download]')).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });
});
