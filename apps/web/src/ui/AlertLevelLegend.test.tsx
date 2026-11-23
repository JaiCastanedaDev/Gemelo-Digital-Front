import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlertLevelLegend } from './AlertLevelLegend';

describe('AlertLevelLegend', () => {
  it('lista los 4 niveles con su descripción corta', () => {
    render(<AlertLevelLegend />);
    expect(screen.getByText('Crítico').closest('li')).toHaveTextContent('Intervención inmediata.');
    expect(screen.getByText('Advertencia').closest('li')).toHaveTextContent('Revisión técnica en 48–72 h.');
    expect(screen.getByText('Informativo').closest('li')).toHaveTextContent('Programar revisión.');
    expect(screen.getByText('Normal').closest('li')).toHaveTextContent('Todo en orden.');
  });
});
