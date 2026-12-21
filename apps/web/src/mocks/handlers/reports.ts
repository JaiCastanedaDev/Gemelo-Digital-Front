import { HttpResponse, http } from 'msw';
import { authenticate, errorResponse, requireRole } from '../auth';
import { parseInstant } from '../instant';
import { SAMPLE_PDF } from '../samplePdf';

function pdfResponse(): Response {
  return new HttpResponse(SAMPLE_PDF, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="salud-estructural.pdf"',
    },
  });
}

export const reportHandlers = [
  http.get('*/api/v1/reports/structural_health', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const forbidden = requireRole(auth, ['ADMIN']);
    if (forbidden) return forbidden;
    const url = new URL(request.url);
    const desde = url.searchParams.get('desde');
    const hasta = url.searchParams.get('hasta');
    // Sin ningún límite se devuelve el reporte por defecto; con uno solo (o un rango inválido) responde 422.
    if (!desde && !hasta) return pdfResponse();
    // Igual que el backend real: solo instantes ISO-8601 en UTC (sufijo Z), nunca días sueltos.
    const from = desde ? parseInstant(desde) : null;
    const to = hasta ? parseInstant(hasta) : null;
    if (from === null || to === null || from >= to) {
      return errorResponse(422, 'VALIDATION_ERROR', 'Rango inválido', [
        { path: 'desde', message: 'desde debe ser anterior a hasta' },
      ]);
    }
    return pdfResponse();
  }),
];
