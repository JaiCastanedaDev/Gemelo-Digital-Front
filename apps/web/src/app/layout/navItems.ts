import type { Role } from '@gd/api';
import { Bell, Box, Building2, Cpu, FileText, Gauge, House, Wind, Wrench, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
  roles: Role[];
}

const BOTH: Role[] = ['ADMIN', 'RESIDENTE'];
const ADMIN: Role[] = ['ADMIN'];

/** Pestañas del prototipo. */
export const TAB_ITEMS: NavItem[] = [
  { to: '/', label: 'Resumen', Icon: House, roles: BOTH },
  { to: '/gemelo', label: 'Gemelo 3D', Icon: Box, roles: BOTH },
  { to: '/consumos', label: 'Consumos', Icon: Gauge, roles: BOTH },
  { to: '/alertas', label: 'Alertas', Icon: Bell, roles: BOTH },
  { to: '/mantenimiento', label: 'Mantenimiento', Icon: Wrench, roles: ADMIN },
];

/** Secciones que la app necesita y el prototipo no tiene: menú "Más". */
export const MORE_ITEMS: NavItem[] = [
  { to: '/estructural', label: 'Estructural', Icon: Building2, roles: ADMIN },
  { to: '/aire', label: 'Calidad del aire', Icon: Wind, roles: BOTH },
  { to: '/sensores', label: 'Sensores', Icon: Cpu, roles: ADMIN },
  { to: '/reportes', label: 'Reportes', Icon: FileText, roles: ADMIN },
];

export const NAV_ITEMS: NavItem[] = [...TAB_ITEMS, ...MORE_ITEMS];

export function navItemsFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
export const tabsFor = (role: Role) => TAB_ITEMS.filter((i) => i.roles.includes(role));
export const moreFor = (role: Role) => MORE_ITEMS.filter((i) => i.roles.includes(role));
