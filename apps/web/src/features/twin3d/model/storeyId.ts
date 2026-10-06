export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Un id por piso, estable y sin repetidos: nombre repetido => sufijo numérico (`piso-1`, `piso-1-2`). */
export function uniqueStoreyIds(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((name, index) => {
    const base = slugify(name) || `piso-${index + 1}`;
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
    used.add(id);
    return id;
  });
}
