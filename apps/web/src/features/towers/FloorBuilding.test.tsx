import type { AlertResidente, Tower } from '@gd/api';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FloorBuilding } from './FloorBuilding';

const floors = ['Sótano', 'Piso 1', 'Piso 2', 'Piso 3', 'Piso 4', 'Piso 5', 'Cubierta'].map((name, order) => ({
  floor_id: `f${order}`,
  name,
  order,
}));
const tower: Tower = {
  tower_id: 't2',
  name: 'Torre 2',
  order: 2,
  model_key: null,
  floors,
  health_score: 75,
  level: 'CRITICAL',
  alerts_summary: { CRITICAL: 1, WARNING: 1, INFO: 0, total: 2 },
};
const alert = (id: string, floor_id: string | null, level: AlertResidente['level'], message: string, acknowledged = false): AlertResidente => ({
  alert_id: id,
  building_id: 'b',
  sensor_id: 's',
  tower_id: 't2',
  floor_id,
  level,
  category: 'structural',
  message,
  timestamp: '2026-10-02T15:00:00Z',
  acknowledged,
});

describe('FloorBuilding (completo)', () => {
  const alerts = [
    alert('a1', 'f0', 'CRITICAL', 'Fuga mayor en cuarto de bombas'),
    alert('a2', 'f6', 'WARNING', 'Humedad alta en cubierta'),
    alert('a3', 'f3', 'INFO', 'Calibración completada'),
    alert('a4', 'f1', 'CRITICAL', 'Ya atendida', true),
  ];

  it('dibuja un botón por piso con su nivel en el nombre accesible', () => {
    render(<FloorBuilding tower={tower} alerts={alerts} />);
    const group = screen.getByRole('group', { name: 'Torre 2 por pisos' });
    expect(within(group).getAllByRole('button')).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Sótano: Crítico' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cubierta: Advertencia' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Piso 3: Óptimo' })).toBeInTheDocument(); // INFO no cambia el nivel
    expect(screen.getByRole('button', { name: 'Piso 1: Óptimo' })).toBeInTheDocument(); // reconocida
  });

  it('muestra la indicación inicial', () => {
    render(<FloorBuilding tower={tower} alerts={alerts} />);
    expect(screen.getByText('Toque un piso para ver su estado. El color indica el nivel de alerta.')).toBeInTheDocument();
  });

  it('Enter abre el detalle con el mensaje de la alerta y la acción', () => {
    render(<FloorBuilding tower={tower} alerts={alerts} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Sótano: Crítico' }), { key: 'Enter' });
    const detail = screen.getByTestId('floor-detail');
    expect(detail).toHaveTextContent('Torre 2 · Sótano');
    expect(detail).toHaveTextContent('Crítico');
    expect(detail).toHaveTextContent('Fuga mayor en cuarto de bombas');
    expect(detail).toHaveTextContent('Intervención inmediata.');
  });

  it('Espacio y clic también abren el detalle; un piso sano dice que no requiere acción', () => {
    render(<FloorBuilding tower={tower} alerts={alerts} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Piso 2: Óptimo' }), { key: ' ' });
    expect(screen.getByTestId('floor-detail')).toHaveTextContent('Sensores dentro de parámetros normales.');
    expect(screen.getByTestId('floor-detail')).toHaveTextContent('Sin acción requerida.');
    fireEvent.click(screen.getByRole('button', { name: 'Cubierta: Advertencia' }));
    expect(screen.getByTestId('floor-detail')).toHaveTextContent('Revisión técnica en 48–72 h.');
  });

  it('los pisos son accesibles con teclado (tabIndex 0)', () => {
    render(<FloorBuilding tower={tower} alerts={[]} />);
    for (const button of screen.getAllByRole('button')) expect(button).toHaveAttribute('tabindex', '0');
  });

  it('avisa de los sensores sin piso asignado', () => {
    render(<FloorBuilding tower={tower} alerts={[]} unplacedSensors={2} />);
    expect(screen.getByText('2 sensores sin piso asignado')).toBeInTheDocument();
  });

  it('no avisa si todos tienen piso, y usa el singular con uno', () => {
    const { rerender } = render(<FloorBuilding tower={tower} alerts={[]} unplacedSensors={0} />);
    expect(screen.queryByText(/sin piso asignado/)).not.toBeInTheDocument();
    rerender(<FloorBuilding tower={tower} alerts={[]} unplacedSensors={1} />);
    expect(screen.getByText('1 sensor sin piso asignado')).toBeInTheDocument();
  });

  it.each([1, 12])('una torre de %i pisos se dibuja completa', (count) => {
    const custom: Tower = {
      ...tower,
      floors: Array.from({ length: count }, (_, order) => ({ floor_id: `x${order}`, name: `Nivel ${order}`, order })),
    };
    render(<FloorBuilding tower={custom} alerts={[]} />);
    expect(screen.getAllByRole('button')).toHaveLength(count);
  });

  it('una torre sin pisos explica que no tiene pisos definidos', () => {
    render(<FloorBuilding tower={{ ...tower, floors: [] }} alerts={[]} />);
    expect(screen.getByText('Esta torre aún no tiene pisos definidos.')).toBeInTheDocument();
  });
});

describe('FloorBuilding (miniatura)', () => {
  it('es un único botón que selecciona la torre', () => {
    const onSelectTower = vi.fn();
    render(<FloorBuilding tower={tower} alerts={[]} size="mini" onSelectTower={onSelectTower} />);
    const button = screen.getByRole('button', { name: 'Ver Torre 2' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(button);
    expect(onSelectTower).toHaveBeenCalledTimes(1);
  });
});
