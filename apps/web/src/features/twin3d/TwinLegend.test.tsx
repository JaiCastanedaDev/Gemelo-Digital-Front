import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TwinLegend } from './TwinLegend';

describe('TwinLegend', () => {
  it('lista los cinco estados con texto y aclara el gris semitransparente', () => {
    render(<TwinLegend showUnknown={false} />);
    const list = screen.getByRole('list', { name: 'Leyenda' });
    for (const label of ['Crítico', 'Advertencia', 'Informativo', 'Normal']) expect(within(list).getByText(label)).toBeInTheDocument();
    expect(within(list).getByText('Sin datos (gris semitransparente)')).toBeInTheDocument();
    expect(within(list).queryByText('Estado no disponible')).not.toBeInTheDocument();
  });
  it('muestra "Estado no disponible" cuando hay sensores sin estado fiable', () => {
    render(<TwinLegend showUnknown />);
    expect(screen.getByText('Estado no disponible')).toBeInTheDocument();
  });
});
