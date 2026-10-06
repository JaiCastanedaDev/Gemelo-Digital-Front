import { createHash } from 'node:crypto';

/**
 * Generador determinista del IFC de ejemplo (IFC4) y de su mapa sensor → elemento.
 * Solo sintaxis "borrable" (sin enums ni parameter properties) para ejecutarlo con Node sin compilar.
 */
export const MODEL_VERSION = 'sample-1';

const IFC_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** GlobalId comprimido de IFC (22 caracteres) a partir de una semilla estable. */
export function ifcGuid(seed: string): string {
  const hash = createHash('sha1').update(`${MODEL_VERSION}:${seed}`).digest().subarray(0, 16);
  let value = 0n;
  for (const byte of hash) value = (value << 8n) | BigInt(byte);
  let out = IFC_CHARS.charAt(Number(value >> 126n));
  for (let shift = 120n; shift >= 0n; shift -= 6n) out += IFC_CHARS.charAt(Number((value >> shift) & 63n));
  return out;
}

interface Storey {
  key: string;
  name: string;
  z: number;
  height: number;
}
interface Zone {
  zone: string;
  storey: string;
  x: number;
  y: number;
  w: number;
  d: number;
}
interface SampleSensor {
  id: string;
  zone: string;
}
export interface TwinMappingEntry {
  sensor_id: string;
  ifc_global_id: string;
  ifc_space: string | null;
  zone: string;
}
export interface TwinMappingFile {
  model_version: string;
  mappings: TwinMappingEntry[];
}

export const STOREYS: readonly Storey[] = [
  { key: 'sotano', name: 'Sótano', z: -3.2, height: 3.0 },
  { key: 'piso1', name: 'Piso 1', z: 0, height: 3.5 },
  { key: 'cubierta', name: 'Cubierta', z: 3.5, height: 3.0 },
];

/** Planta de 40 × 24 m; coordenadas en metros dentro de cada piso. */
const ZONES: readonly Zone[] = [
  { zone: 'Sótano Torre 1', storey: 'sotano', x: 0, y: 0, w: 12, d: 12 },
  { zone: 'Sótano Torre 2', storey: 'sotano', x: 28, y: 0, w: 12, d: 12 },
  { zone: 'Cuarto de bombas', storey: 'sotano', x: 14, y: 0, w: 10, d: 8 },
  { zone: 'Subestación', storey: 'sotano', x: 14, y: 10, w: 10, d: 8 },
  { zone: 'Parqueadero sótano', storey: 'sotano', x: 0, y: 14, w: 12, d: 10 },
  { zone: 'Lobby Torre 1', storey: 'piso1', x: 0, y: 0, w: 12, d: 12 },
  { zone: 'Lobby Torre 2', storey: 'piso1', x: 28, y: 0, w: 12, d: 12 },
  { zone: 'Gimnasio', storey: 'piso1', x: 14, y: 0, w: 10, d: 10 },
  { zone: 'Salón social', storey: 'piso1', x: 14, y: 12, w: 14, d: 10 },
  { zone: 'Cubierta Torre 1', storey: 'cubierta', x: 0, y: 0, w: 12, d: 12 },
  { zone: 'Cubierta Torre 2', storey: 'cubierta', x: 28, y: 0, w: 12, d: 12 },
  { zone: 'Cuarto de máquinas Torre 1', storey: 'cubierta', x: 0, y: 14, w: 10, d: 8 },
  { zone: 'Cuarto de máquinas Torre 2', storey: 'cubierta', x: 30, y: 14, w: 10, d: 8 },
];

/** Los mismos 22 sensores y zonas que el seed de mocks (un test vigila que no se desincronicen). */
export const SAMPLE_SENSORS: readonly SampleSensor[] = [
  ...['t1', 't2'].flatMap((tower) =>
    ['sotano', 'cubierta'].flatMap((level) => {
      const zone = `${level === 'sotano' ? 'Sótano' : 'Cubierta'} Torre ${tower.slice(1)}`;
      return ['acc', 'incl', 'crack'].map((kind) => ({ id: `${kind}-${tower}-${level}`, zone }));
    }),
  ),
  { id: 'water-main', zone: 'Cuarto de bombas' },
  { id: 'water-irrigation', zone: 'Cuarto de bombas' },
  { id: 'power-elev-t1', zone: 'Cuarto de máquinas Torre 1' },
  { id: 'power-elev-t2', zone: 'Cuarto de máquinas Torre 2' },
  { id: 'power-common', zone: 'Subestación' },
  { id: 'co2-gym', zone: 'Gimnasio' },
  { id: 'co2-salon', zone: 'Salón social' },
  { id: 'co2-lobby-t1', zone: 'Lobby Torre 1' },
  { id: 'co2-lobby-t2', zone: 'Lobby Torre 2' },
  { id: 'co2-parking', zone: 'Parqueadero sótano' },
];

const str = (text: string): string => `'${text.replace(/'/g, "''")}'`;
const num = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));
const ref = (id: number): string => `#${id}`;

class Step {
  readonly lines: string[] = [];
  add(body: string): number {
    const id = this.lines.length + 1;
    this.lines.push(`#${id}=${body};`);
    return id;
  }
}

export function buildSample(): { ifc: string; twinMapping: TwinMappingFile } {
  const s = new Step();
  const origin = s.add('IFCCARTESIANPOINT((0.,0.,0.))');
  const axis = s.add(`IFCAXIS2PLACEMENT3D(${ref(origin)},$,$)`);
  const context = s.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ref(axis)},$)`);
  const body = s.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ref(context)},$,.MODEL_VIEW.,$)`);
  const lengthUnit = s.add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
  const units = s.add(`IFCUNITASSIGNMENT((${ref(lengthUnit)}))`);
  const project = s.add(
    `IFCPROJECT('${ifcGuid('project')}',$,${str('Conjunto Demo')},$,$,$,$,(${ref(context)}),${ref(units)})`,
  );

  const placement = (parent: number | null, x: number, y: number, z: number): number => {
    const point = s.add(`IFCCARTESIANPOINT((${num(x)},${num(y)},${num(z)}))`);
    const axis3 = s.add(`IFCAXIS2PLACEMENT3D(${ref(point)},$,$)`);
    return s.add(`IFCLOCALPLACEMENT(${parent === null ? '$' : ref(parent)},${ref(axis3)})`);
  };
  const box = (w: number, d: number, h: number): number => {
    const center = s.add(`IFCCARTESIANPOINT((${num(w / 2)},${num(d / 2)}))`);
    const axis2 = s.add(`IFCAXIS2PLACEMENT2D(${ref(center)},$)`);
    const profile = s.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ref(axis2)},${num(w)},${num(d)})`);
    const direction = s.add('IFCDIRECTION((0.,0.,1.))');
    const solid = s.add(`IFCEXTRUDEDAREASOLID(${ref(profile)},${ref(axis)},${ref(direction)},${num(h)})`);
    const rep = s.add(`IFCSHAPEREPRESENTATION(${ref(body)},'Body','SweptSolid',(${ref(solid)}))`);
    return s.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${ref(rep)}))`);
  };

  const sitePlacement = placement(null, 0, 0, 0);
  const site = s.add(
    `IFCSITE('${ifcGuid('site')}',$,${str('Conjunto Demo')},$,$,${ref(sitePlacement)},$,$,.ELEMENT.,$,$,$,$,$)`,
  );
  const buildingPlacement = placement(sitePlacement, 0, 0, 0);
  const building = s.add(
    `IFCBUILDING('${ifcGuid('building')}',$,${str('Torres 1 y 2')},$,$,${ref(buildingPlacement)},$,$,.ELEMENT.,$,$,$)`,
  );
  s.add(`IFCRELAGGREGATES('${ifcGuid('rel-project-site')}',$,$,$,${ref(project)},(${ref(site)}))`);
  s.add(`IFCRELAGGREGATES('${ifcGuid('rel-site-building')}',$,$,$,${ref(site)},(${ref(building)}))`);

  const storeyIds = new Map<string, number>();
  const storeyPlacements = new Map<string, number>();
  for (const storey of STOREYS) {
    const pl = placement(buildingPlacement, 0, 0, storey.z);
    storeyPlacements.set(storey.key, pl);
    storeyIds.set(
      storey.key,
      s.add(
        `IFCBUILDINGSTOREY('${ifcGuid(`storey:${storey.key}`)}',$,${str(storey.name)},$,$,${ref(pl)},$,$,.ELEMENT.,${num(storey.z)})`,
      ),
    );
  }
  s.add(
    `IFCRELAGGREGATES('${ifcGuid('rel-building-storeys')}',$,$,$,${ref(building)},(${[...storeyIds.values()].map(ref).join(',')}))`,
  );

  const contained = new Map<string, number[]>(STOREYS.map((st) => [st.key, []]));
  const spaces = new Map<string, number[]>(STOREYS.map((st) => [st.key, []]));
  for (const zone of ZONES) {
    const storey = STOREYS.find((st) => st.key === zone.storey);
    const storeyPlacement = storeyPlacements.get(zone.storey);
    if (!storey || storeyPlacement === undefined) throw new Error(`Piso desconocido: ${zone.storey}`);
    const space = s.add(
      `IFCSPACE('${ifcGuid(`space:${zone.zone}`)}',$,${str(zone.zone)},$,$,${ref(placement(storeyPlacement, zone.x, zone.y, 0))},${ref(box(zone.w, zone.d, storey.height - 0.2))},$,.ELEMENT.,.INTERNAL.,$)`,
    );
    spaces.get(zone.storey)?.push(space);
    const slab = s.add(
      `IFCSLAB('${ifcGuid(`slab:${zone.zone}`)}',$,${str(`Losa ${zone.zone}`)},$,$,${ref(placement(storeyPlacement, zone.x, zone.y, -0.2))},${ref(box(zone.w, zone.d, 0.2))},$,.FLOOR.)`,
    );
    contained.get(zone.storey)?.push(slab);
  }
  for (const storey of STOREYS) {
    const storeyId = storeyIds.get(storey.key);
    if (storeyId === undefined) continue;
    s.add(
      `IFCRELAGGREGATES('${ifcGuid(`rel-spaces:${storey.key}`)}',$,$,$,${ref(storeyId)},(${(spaces.get(storey.key) ?? []).map(ref).join(',')}))`,
    );
  }

  // Un elemento ("nodo") por sensor, dentro de su zona.
  const perZone = new Map<string, number>();
  const mappings: TwinMappingEntry[] = [];
  for (const sensor of SAMPLE_SENSORS) {
    const zone = ZONES.find((z) => z.zone === sensor.zone);
    const storey = STOREYS.find((st) => st.key === zone?.storey);
    const storeyPlacement = zone ? storeyPlacements.get(zone.storey) : undefined;
    if (!zone || !storey || storeyPlacement === undefined) throw new Error(`Zona desconocida: ${sensor.zone}`);
    const index = perZone.get(zone.zone) ?? 0;
    perZone.set(zone.zone, index + 1);
    const x = zone.x + 1.5 + (index % 3) * 2.5;
    const y = zone.y + 1.5 + Math.floor(index / 3) * 2.5;
    const guid = ifcGuid(`sensor:${sensor.id}`);
    const element = s.add(
      `IFCBUILDINGELEMENTPROXY('${guid}',$,${str(`Nodo ${sensor.id}`)},$,$,${ref(placement(storeyPlacement, x, y, 0))},${ref(box(1, 1, Math.min(2.2, storey.height - 0.6)))},$,$)`,
    );
    contained.get(zone.storey)?.push(element);
    mappings.push({ sensor_id: sensor.id, ifc_global_id: guid, ifc_space: null, zone: sensor.zone });
  }
  for (const storey of STOREYS) {
    const storeyId = storeyIds.get(storey.key);
    if (storeyId === undefined) continue;
    s.add(
      `IFCRELCONTAINEDINSPATIALSTRUCTURE('${ifcGuid(`rel-contained:${storey.key}`)}',$,$,$,(${(contained.get(storey.key) ?? []).map(ref).join(',')}),${ref(storeyId)})`,
    );
  }

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME('${MODEL_VERSION}.ifc','2026-10-02T00:00:00',('Gemelo Digital'),('Gemelo Digital'),'generate-sample-ifc','generate-sample-ifc','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
  ];
  const ifc = [...header, ...s.lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  return { ifc, twinMapping: { model_version: MODEL_VERSION, mappings } };
}
