import { describe, expect, it } from 'vitest';
import { readMaintenanceView, withMaintenanceView } from './maintenanceView';

describe('maintenanceView', () => {
  it('por defecto muestra pendientes y no abre el formulario', () => {
    expect(readMaintenanceView(new URLSearchParams(''))).toEqual({ tab: 'pendientes', creating: false, description: '' });
  });
  it('lee la pestaña y la tarea nueva con descripción limpia', () => {
    const view = readMaintenanceView(new URLSearchParams('estado=completadas&nueva=1&descripcion=Revisar%00%20sensor%20acc-1'));
    expect(view).toEqual({ tab: 'completadas', creating: true, description: 'Revisar sensor acc-1' });
  });
  it('ignora valores inválidos y acota la descripción', () => {
    const view = readMaintenanceView(new URLSearchParams(`estado=hack&nueva=si&descripcion=${'x'.repeat(900)}`));
    expect(view.tab).toBe('pendientes');
    expect(view.creating).toBe(false);
    expect(view.description).toHaveLength(500);
  });
  it('cerrar el formulario borra nueva y descripcion; cambiar de pestaña las conserva', () => {
    const base = new URLSearchParams('nueva=1&descripcion=Hola&estado=progreso');
    expect(withMaintenanceView(base, { creating: false }).toString()).toBe('estado=progreso');
    expect(withMaintenanceView(base, { tab: 'pendientes' }).toString()).toBe('nueva=1&descripcion=Hola');
    expect(withMaintenanceView(new URLSearchParams(''), { creating: true }).toString()).toBe('nueva=1');
  });
});
