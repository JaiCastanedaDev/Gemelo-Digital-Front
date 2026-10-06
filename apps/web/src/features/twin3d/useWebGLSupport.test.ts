import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectWebGL } from './useWebGLSupport';

afterEach(() => vi.unstubAllGlobals());

describe('detectWebGL', () => {
  it('en jsdom (sin WebGL) es falso y no escribe ruido en consola', () => {
    const error = vi.spyOn(console, 'error');
    expect(detectWebGL()).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });
  it('es verdadero si el navegador crea un contexto', () => {
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as RenderingContext);
    expect(detectWebGL()).toBe(true);
  });
  it('es falso si crear el contexto falla o devuelve null', () => {
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(detectWebGL()).toBe(false);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('boom');
    });
    expect(detectWebGL()).toBe(false);
  });
});
