export interface UploadedFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, from: number): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/** Lector multipart mínimo del campo `evidence`: `request.formData()` de undici falla con el `File` de jsdom. */
function parseEvidence(body: Uint8Array, contentType: string): UploadedFile | null {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const encoder = new TextEncoder();
  const marker = encoder.encode(`--${boundary?.[1] ?? boundary?.[2] ?? ''}`);
  const separator = encoder.encode('\r\n\r\n');
  const decoder = new TextDecoder();
  let cursor = indexOfBytes(body, marker, 0);
  while (cursor !== -1) {
    const start = cursor + marker.length;
    const next = indexOfBytes(body, marker, start);
    if (next === -1) break;
    const headerEnd = indexOfBytes(body, separator, start);
    if (headerEnd !== -1 && headerEnd < next) {
      const headers = decoder.decode(body.slice(start, headerEnd));
      if (/name="evidence"/.test(headers) && /filename="/.test(headers)) {
        const name = /filename="([^"]*)"/.exec(headers)?.[1] ?? '';
        const bytes = body.slice(headerEnd + separator.length, next - 2);
        // Navegador sin archivo elegido: filename vacío y cuerpo vacío.
        if (name === '' && bytes.length === 0) return null;
        return {
          name: name || 'evidencia',
          type: /content-type:\s*([^\r\n;]+)/i.exec(headers)?.[1]?.trim() ?? '',
          bytes,
        };
      }
    }
    cursor = next;
  }
  return null;
}

export async function readEvidence(request: Request): Promise<UploadedFile | null> {
  const bytes = new Uint8Array(await request.arrayBuffer());
  return parseEvidence(bytes, request.headers.get('content-type') ?? '');
}
