export type TwinErrorKind = 'descarga' | 'mapa' | 'modelo' | 'webgl';

export class TwinLoadError extends Error {
  readonly kind: TwinErrorKind;
  constructor(kind: TwinErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TwinLoadError';
    this.kind = kind;
  }
}
