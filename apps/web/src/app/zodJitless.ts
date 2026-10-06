import { z } from 'zod';

/**
 * Zod compila los validadores con `new Function` (JIT). La CSP del build no permite `unsafe-eval`:
 * el intento se captura, pero el navegador lo reporta como violación. En modo `jitless` valida
 * sin eval (algo más lento, irrelevante a este volumen de datos).
 */
z.config({ jitless: true });
