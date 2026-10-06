import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TwinSensorList } from './TwinSensorList';

const items = [
  {
    sensorId: 'a',
    name: 'Sensor A',
    zone: 'Lobby',
    lastSeenAt: null,
    status: { sensorId: 'a', level: 'CRITICAL' as const, lastSeenAt: new Date(), zone: 'Lobby', category: 'comfort' as const },
  },
  { sensorId: 'b', name: 'Sensor B', zone: 'Sótano', lastSeenAt: null, status: undefined },
];

describe('TwinSensorList', () => {
  it('lista cada sensor con su estado en texto y "Estado no disponible" si no es fiable', () => {
    render(<TwinSensorList items={items} selectedId={null} now={new Date()} onSelect={() => {}} />);
    const list = screen.getByRole('list', { name: 'Sensores en el modelo' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list).toHaveTextContent('Crítico');
    expect(list).toHaveTextContent('Estado no disponible');
    expect(list).not.toHaveTextContent('Normal');
  });
  it('seleccionar por teclado avisa y marca el actual', async () => {
    const onSelect = vi.fn();
    render(<TwinSensorList items={items} selectedId="a" now={new Date()} onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: /Sensor A/ })).toHaveAttribute('aria-current', 'true');
    screen.getByRole('button', { name: /Sensor B/ }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('b');
  });
});
