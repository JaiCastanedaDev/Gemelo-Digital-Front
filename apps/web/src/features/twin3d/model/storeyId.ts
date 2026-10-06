/** Largo máximo del id de un piso en la URL (`twinView.ts` acepta 1–32). */
const MAX_ID = 32;
const MAX_BASE = 24;

export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Un id por piso, estable, sin repetidos y de a lo sumo 32 caracteres (el base se recorta a 24):
 * nombre repetido => sufijo numérico (`piso-1`, `piso-1-2`).
 */
export function uniqueStoreyIds(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((name, index) => {
    const base = (slugify(name).slice(0, MAX_BASE).replace(/-+$/g, '') || `piso-${index + 1}`).slice(0, MAX_BASE);
    let id = base;
    for (let n = 2; used.has(id); n += 1) {
      const suffix = `-${n}`;
      id = `${base.slice(0, MAX_ID - suffix.length)}${suffix}`;
    }
    used.add(id);
    return id;
  });
}
