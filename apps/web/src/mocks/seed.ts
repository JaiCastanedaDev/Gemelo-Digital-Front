import type { AlertAdmin, MaintenanceTask, Role, Sensor, Tower } from '@gd/api';
import { addDays, bogotaToday } from '@gd/domain';
import { SAMPLE_PDF, SAMPLE_PNG } from './samplePdf';

export const BUILDING_ID = 'bld-demo-01';
export const DEMO_PASSWORD = 'Demo1234!';
export const ADMIN_EMAIL = 'admin@demo.co';
export const RESIDENTE_EMAIL = 'residente@demo.co';
/** Cualquier login con este correo responde 429 (para probar el rate limit). */
export const RATE_LIMITED_EMAIL = 'limite@demo.co';

export const SCENARIOS = ['sano', 'critico', 'caido', 'vacio', 'sin-torres'] as const;
export type Scenario = (typeof SCENARIOS)[number];

export function isScenario(value: unknown): value is Scenario {
  return typeof value === 'string' && (SCENARIOS as readonly string[]).includes(value);
}

export interface MockUser {
  id: string;
  email: string;
  password: string;
  name: string;
  role: Role;
  buildingId: string;
}

export const USERS: MockUser[] = [
  {
    id: 'usr-admin-01',
    email: ADMIN_EMAIL,
    password: DEMO_PASSWORD,
    name: 'Administración Demo',
    role: 'ADMIN',
    buildingId: BUILDING_ID,
  },
  {
    id: 'usr-res-01',
    email: RESIDENTE_EMAIL,
    password: DEMO_PASSWORD,
    name: 'Residente Demo',
    role: 'RESIDENTE',
    buildingId: BUILDING_ID,
  },
];

const MIN = 60_000;

/** Torre tal como la guarda el backend; el puntaje y el nivel se calculan al responder. */
export type MockTower = Pick<Tower, 'tower_id' | 'name' | 'order' | 'model_key' | 'floors'>;

const TOWER_DEFS = [
  { id: 'tower-1', name: 'Torre 1', order: 1, model_key: 'sample-1', floors: ['Sótano', 'Planta baja', 'Piso 1', 'Piso 2', 'Piso 3'] },
  {
    id: 'tower-2',
    name: 'Torre 2',
    order: 2,
    model_key: null,
    floors: ['Sótano', 'Piso 1', 'Piso 2', 'Piso 3', 'Piso 4', 'Piso 5', 'Cubierta'],
  },
] as const;

/** Torres del conjunto. Sin torres en los escenarios vacío y sin-torres. */
export function createTowers(scenario: Scenario): MockTower[] {
  if (scenario === 'vacio' || scenario === 'sin-torres') return [];
  return TOWER_DEFS.map((t) => ({
    tower_id: t.id,
    name: t.name,
    order: t.order,
    model_key: t.model_key,
    floors: t.floors.map((name, order) => ({ floor_id: `${t.id}-floor-${order}`, name, order })),
  }));
}

/** Sensor → [torre, piso]. Los que no están aquí son zonas comunes. Igual que el seed del backend. */
const PLACE: Record<string, [string, string]> = {
  'acc-t1-sotano': ['tower-1', 'Sótano'],
  'incl-t1-sotano': ['tower-1', 'Sótano'],
  'crack-t1-sotano': ['tower-1', 'Sótano'],
  'acc-t1-cubierta': ['tower-1', 'Piso 3'],
  'incl-t1-cubierta': ['tower-1', 'Piso 3'],
  'crack-t1-cubierta': ['tower-1', 'Piso 3'],
  'acc-t2-sotano': ['tower-2', 'Sótano'],
  'incl-t2-sotano': ['tower-2', 'Sótano'],
  'crack-t2-sotano': ['tower-2', 'Sótano'],
  'acc-t2-cubierta': ['tower-2', 'Cubierta'],
  'incl-t2-cubierta': ['tower-2', 'Cubierta'],
  'crack-t2-cubierta': ['tower-2', 'Cubierta'],
  'power-elev-t1': ['tower-1', 'Sótano'],
  'power-elev-t2': ['tower-2', 'Sótano'],
  'co2-lobby-t1': ['tower-1', 'Planta baja'],
  'co2-lobby-t2': ['tower-2', 'Piso 1'],
};

function floorIdOf(towerId: string, floorName: string): string {
  const def = TOWER_DEFS.find((t) => t.id === towerId);
  return `${towerId}-floor-${(def?.floors as readonly string[]).indexOf(floorName)}`;
}

function placeSensors(sensors: Sensor[], scenario: Scenario): Sensor[] {
  return sensors.map((s) => {
    const place = scenario === 'sin-torres' ? undefined : PLACE[s.sensor_id];
    return { ...s, tower_id: place ? place[0] : null, floor_id: place ? floorIdOf(place[0], place[1]) : null };
  });
}

function sensor(
  now: number,
  id: string,
  name: string,
  sensorType: string,
  category: Sensor['category'],
  zone: string,
  unit: string,
  lastValues: Record<string, number>,
): Sensor {
  return {
    sensor_id: id,
    name,
    sensor_type: sensorType,
    category,
    zone,
    unit,
    status: 'ACTIVE',
    last_values: lastValues,
    last_battery_pct: 87,
    firmware_version: '1.4.2',
    last_seen_at: new Date(now - MIN).toISOString(),
  };
}

/** 22 sensores: 12 estructurales, 5 de consumo, 5 de CO₂. Solo zonas comunes. */
function baseSensors(now: number): Sensor[] {
  const list: Sensor[] = [];
  const towers = [
    [1, 'Torre 1'],
    [2, 'Torre 2'],
  ] as const;
  const levels = [
    ['sotano', 'Sótano'],
    ['cubierta', 'Cubierta'],
  ] as const;
  for (const [t, tower] of towers) {
    for (const [levelId, level] of levels) {
      const zone = `${level} ${tower}`;
      list.push(
        sensor(
          now,
          `acc-t${t}-${levelId}`,
          `Acelerómetro ${zone}`,
          'accelerometer',
          'structural',
          zone,
          'g',
          { x: 0.002, y: 0.001, z: 0.998 },
        ),
      );
      list.push(
        sensor(
          now,
          `incl-t${t}-${levelId}`,
          `Inclinómetro ${zone}`,
          'inclinometer',
          'structural',
          zone,
          '°',
          { x: 0.02, y: 0.01 },
        ),
      );
      list.push(
        sensor(
          now,
          `crack-t${t}-${levelId}`,
          `Fisurómetro ${zone}`,
          'crack_meter',
          'structural',
          zone,
          'mm',
          { width: 0.4 },
        ),
      );
    }
  }
  list.push(
    sensor(
      now,
      'water-main',
      'Medidor acueducto principal',
      'water_flow',
      'consumption',
      'Cuarto de bombas',
      'm³/h',
      { flow: 3.2 },
    ),
  );
  list.push(
    sensor(
      now,
      'water-irrigation',
      'Medidor riego zonas verdes',
      'water_flow',
      'consumption',
      'Cuarto de bombas',
      'm³/h',
      { flow: 0.6 },
    ),
  );
  list.push(
    sensor(
      now,
      'power-elev-t1',
      'Energía ascensores Torre 1',
      'power',
      'consumption',
      'Cuarto de máquinas Torre 1',
      'kW',
      { power: 7.4 },
    ),
  );
  list.push(
    sensor(
      now,
      'power-elev-t2',
      'Energía ascensores Torre 2',
      'power',
      'consumption',
      'Cuarto de máquinas Torre 2',
      'kW',
      { power: 6.9 },
    ),
  );
  list.push(
    sensor(
      now,
      'power-common',
      'Energía iluminación zonas comunes',
      'power',
      'consumption',
      'Subestación',
      'kW',
      { power: 4.1 },
    ),
  );
  const co2: [string, string, number][] = [
    ['co2-gym', 'Gimnasio', 650],
    ['co2-salon', 'Salón social', 720],
    ['co2-lobby-t1', 'Lobby Torre 1', 540],
    ['co2-lobby-t2', 'Lobby Torre 2', 560],
    ['co2-parking', 'Parqueadero sótano', 780],
  ];
  for (const [id, zone, ppm] of co2) {
    list.push(sensor(now, id, `CO₂ ${zone}`, 'co2', 'comfort', zone, 'ppm', { co2: ppm }));
  }
  return list;
}

type AlertSeed = Pick<AlertAdmin, 'sensor_id' | 'level' | 'category' | 'message'> & Partial<AlertAdmin>;

function alert(now: number, seq: number, minutesAgo: number, fields: AlertSeed): AlertAdmin {
  const timestamp = new Date(now - minutesAgo * MIN);
  const ymd = timestamp.toISOString().slice(0, 10).replace(/-/g, '');
  return {
    alert_id: `alrt-${ymd}-${String(seq).padStart(5, '0')}`,
    building_id: BUILDING_ID,
    timestamp: timestamp.toISOString(),
    acknowledged: false,
    value_triggered: null,
    threshold_configured: null,
    occurrence_count: 1,
    acknowledged_by: null,
    acknowledged_at: null,
    ...fields,
  };
}

export function createSeed(scenario: Scenario, now: number): { sensors: Sensor[]; alerts: AlertAdmin[] } {
  if (scenario === 'vacio') return { sensors: [], alerts: [] };

  const sensors = placeSensors(baseSensors(now), scenario);
  const alerts: AlertAdmin[] = [
    alert(now, 1, 180, {
      sensor_id: 'co2-gym',
      level: 'INFO',
      category: 'comfort',
      message: 'Batería por debajo del 20 %',
      value_triggered: 18,
      threshold_configured: 20,
    }),
    alert(now, 2, 240, {
      sensor_id: 'co2-parking',
      level: 'INFO',
      category: 'comfort',
      message: 'Batería por debajo del 20 %',
      value_triggered: 15,
      threshold_configured: 20,
    }),
    alert(now, 3, 300, {
      sensor_id: 'water-main',
      level: 'WARNING',
      category: 'consumption',
      message: 'Caudal superior al umbral configurado',
      value_triggered: 6.1,
      threshold_configured: 5,
      acknowledged: true,
      acknowledged_by: 'usr-admin-01',
      acknowledged_at: new Date(now - 60 * MIN).toISOString(),
    }),
  ];

  const setOffline = (id: string) => {
    const target = sensors.find((s) => s.sensor_id === id);
    if (target) target.last_seen_at = new Date(now - 40 * MIN).toISOString();
  };

  if (scenario === 'critico') {
    alerts.push(
      alert(now, 4, 4, {
        sensor_id: 'acc-t1-sotano',
        level: 'CRITICAL',
        category: 'structural',
        message: 'Aceleración superior al umbral configurado',
        value_triggered: 0.35,
        threshold_configured: 0.2,
        occurrence_count: 12,
      }),
      alert(now, 5, 25, {
        sensor_id: 'crack-t2-cubierta',
        level: 'WARNING',
        category: 'structural',
        message: 'Cambio medido en la apertura de fisura',
        value_triggered: 0.9,
        threshold_configured: 0.8,
      }),
    );
    setOffline('incl-t2-sotano');
    const salon = sensors.find((s) => s.sensor_id === 'co2-salon');
    if (salon) salon.last_values = { co2: 1450 };
  }

  if (scenario === 'caido') {
    [
      'acc-t2-sotano',
      'incl-t2-sotano',
      'crack-t2-sotano',
      'acc-t2-cubierta',
      'incl-t2-cubierta',
      'crack-t2-cubierta',
    ].forEach(setOffline);
  }

  // Como en el backend, la alerta copia la torre y el piso de su sensor.
  const placed = alerts.map((a) => {
    const s = sensors.find((candidate) => candidate.sensor_id === a.sensor_id);
    return { ...a, tower_id: s?.tower_id ?? null, floor_id: s?.floor_id ?? null };
  });
  return { sensors, alerts: placed };
}

/** En el escenario sin torres, las tareas son del conjunto. */
const towerOf = (scenario: Scenario, id: string): string | null => (scenario === 'sin-torres' ? null : id);

export function createTasks(
  scenario: Scenario,
  now: number,
): { tasks: MaintenanceTask[]; files: Map<string, { type: string; bytes: Uint8Array }> } {
  const files = new Map<string, { type: string; bytes: Uint8Array }>();
  if (scenario === 'vacio') return { tasks: [], files };
  const today = bogotaToday(new Date(now));
  const day = (offset: number): string => addDays(today, offset) ?? today;
  const DAY = 24 * 60 * MIN;
  const open = (
    id: string,
    description: string,
    due: string | null,
    status: 'PENDING' | 'IN_PROGRESS' = 'PENDING',
    tower_id: string | null = null,
  ): MaintenanceTask => ({
    id,
    tower_id,
    description,
    status,
    due_date: due,
    completed_at: null,
    completed_by: null,
    evidence_url: null,
  });
  files.set('mt-0005-evidencia.png', { type: 'image/png', bytes: SAMPLE_PNG });
  files.set('mt-0006-informe.pdf', { type: 'application/pdf', bytes: SAMPLE_PDF });
  const tasks: MaintenanceTask[] = [
    open('mt-0001', 'Revisar la bomba del cuarto de máquinas Torre 1', day(-3), 'PENDING', towerOf(scenario, 'tower-1')),
    open('mt-0002', 'Calibrar el inclinómetro del nivel 5 Torre 2', day(5), 'PENDING', towerOf(scenario, 'tower-2')),
    open('mt-0003', 'Inspeccionar el sellado de las fisuras del sótano', null),
    open('mt-0004', 'Cambiar baterías de los sensores de CO₂', day(1), 'IN_PROGRESS'),
    {
      ...open('mt-0005', 'Limpiar el medidor de acueducto principal', day(-3)),
      status: 'DONE',
      completed_at: new Date(now - 2 * DAY).toISOString(),
      completed_by: 'usr-admin-01',
      evidence_url: '/api/v1/uploads/mt-0005-evidencia.png',
    },
    {
      ...open('mt-0006', 'Inspección anual de ascensores Torre 2', day(-12), 'PENDING', towerOf(scenario, 'tower-2')),
      status: 'DONE',
      completed_at: new Date(now - 10 * DAY).toISOString(),
      completed_by: 'usr-admin-01',
      evidence_url: '/api/v1/uploads/mt-0006-informe.pdf',
    },
  ];
  return { tasks, files };
}
