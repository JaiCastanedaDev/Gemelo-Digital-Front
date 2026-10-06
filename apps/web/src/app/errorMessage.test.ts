import { ApiError, ContractDriftError } from '@gd/api';
import { describe, expect, it } from 'vitest';
import { errorMessage } from './errorMessage';

const apiError = (status: number) => new ApiError({ status, code: `HTTP_${status}`, message: 'del servidor' });

describe('errorMessage', () => {
  it('traduce los casos conocidos', () => {
    expect(errorMessage(apiError(0))).toMatch(/No se pudo conectar/);
    expect(errorMessage(apiError(403))).toMatch(/No tienes permiso/);
    expect(errorMessage(apiError(404))).toMatch(/No encontramos/);
    expect(errorMessage(apiError(429))).toMatch(/Demasiadas solicitudes/);
    expect(errorMessage(apiError(503))).toMatch(/El servidor tuvo un problema/);
    expect(errorMessage(new ContractDriftError({ method: 'GET', path: '/x', issues: [] }))).toMatch(/formato inesperado/);
  });
  it('traduce el 401 a un mensaje de sesión expirada, sin usar el texto del backend', () => {
    expect(errorMessage(apiError(401))).toBe('Tu sesión expiró. Vuelve a ingresar.');
  });
  it('usa el mensaje del backend para otros códigos y uno genérico para lo desconocido', () => {
    expect(errorMessage(apiError(409))).toBe('del servidor');
    expect(errorMessage('???')).toMatch(/Ocurrió un error inesperado/);
  });

  it('traduce los errores de subida y de evidencia', () => {
    expect(errorMessage(new ApiError({ status: 413, code: 'UPLOAD_TOO_LARGE', message: 'x' }))).toBe('El archivo supera 5 MB.');
    expect(errorMessage(new ApiError({ status: 413, code: 'HTTP_413', message: 'x' }))).toBe('El archivo supera 5 MB.');
    expect(errorMessage(new ApiError({ status: 422, code: 'UPLOAD_INVALID_TYPE', message: 'x' }))).toBe(
      'Formato no permitido. Usa JPG, PNG, WebP o PDF.',
    );
    expect(errorMessage(new ApiError({ status: 0, code: 'UNSAFE_URL', message: 'x' }))).toBe('No se puede abrir la evidencia.');
    expect(errorMessage(new ApiError({ status: 0, code: 'UPLOAD_UNSUPPORTED', message: 'x' }))).toBe(
      'Este dispositivo no permite subir archivos.',
    );
  });
});
