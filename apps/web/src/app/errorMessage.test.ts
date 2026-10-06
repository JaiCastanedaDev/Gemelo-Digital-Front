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
  it('nunca muestra el texto crudo del backend: usa mensajes en español', () => {
    expect(errorMessage(new ApiError({ status: 409, code: 'ALREADY_DONE', message: 'La tarea ya está completada' }))).toBe('Esta tarea ya fue completada.');
    expect(errorMessage(apiError(409))).toBe('La información cambió mientras trabajabas. Actualiza e inténtalo de nuevo.');
    expect(errorMessage(new ApiError({ status: 422, code: 'UPLOAD_MISSING', message: 'Falta el archivo de evidencia' }))).toBe('Selecciona un archivo de evidencia.');
    expect(errorMessage(apiError(400))).toBe('Los datos enviados no son válidos. Revísalos e inténtalo de nuevo.');
    expect(errorMessage(apiError(422))).toBe('Los datos enviados no son válidos. Revísalos e inténtalo de nuevo.');
    expect(errorMessage(new ApiError({ status: 418, code: 'HTTP_418', message: "I'm a teapot" }))).toMatch(/Ocurrió un error inesperado/);
    expect(errorMessage('???')).toMatch(/Ocurrió un error inesperado/);
  });

  it('traduce los errores de subida y de evidencia', () => {
    expect(errorMessage(new ApiError({ status: 413, code: 'UPLOAD_TOO_LARGE', message: 'x' }))).toBe('El archivo supera 5 MB.');
    expect(errorMessage(new ApiError({ status: 413, code: 'HTTP_413', message: 'x' }))).toBe('El servidor rechazó el archivo por su tamaño.');
    expect(errorMessage(new ApiError({ status: 422, code: 'UPLOAD_INVALID_TYPE', message: 'x' }))).toBe(
      'Formato no permitido. Usa JPG, PNG, WebP o PDF.',
    );
    expect(errorMessage(new ApiError({ status: 0, code: 'UNSAFE_URL', message: 'x' }))).toBe('No se puede abrir la evidencia.');
    expect(errorMessage(new ApiError({ status: 0, code: 'UPLOAD_UNSUPPORTED', message: 'x' }))).toBe(
      'Este dispositivo no permite subir archivos.',
    );
  });
});
