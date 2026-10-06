import * as OBC from '@thatopen/components';
import * as FRAGS from '@thatopen/fragments';
import * as THREE from 'three';
import { TWIN_STYLE, type TwinStyleKey } from '../model/statusStyle';
import { uniqueStoreyIds } from '../model/storeyId';
import { computeVisibleIds } from '../model/visibility';
import type { TwinEngine, TwinEngineFactory, TwinEngineOptions, TwinModelInfo } from './twinEngine';

const PULSE_COLOR = '#ffffff';
const PULSE_STEPS = 6;
const PULSE_INTERVAL_MS = 380;

function material(style: { color: string; opacity: number; transparent: boolean }): FRAGS.MaterialDefinition {
  return {
    color: new THREE.Color(style.color),
    renderedFaces: FRAGS.RenderedFaces.TWO,
    opacity: style.opacity,
    transparent: style.transparent,
  };
}

function attributeText(item: FRAGS.ItemData | undefined, key: string): string | null {
  const attribute: unknown = item?.[key];
  if (
    typeof attribute === 'object' &&
    attribute !== null &&
    'value' in attribute &&
    typeof attribute.value === 'string'
  ) {
    return attribute.value;
  }
  return null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function buildEngine(
  components: OBC.Components,
  container: HTMLElement,
  options: TwinEngineOptions,
): Promise<TwinEngine> {
  const worlds = components.get(OBC.Worlds);
  const world = worlds.create<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>();
  world.scene = new OBC.SimpleScene(components);
  const renderer = new OBC.SimpleRenderer(components, container);
  world.renderer = renderer;
  world.camera = new OBC.SimpleCamera(components);
  components.init();
  world.scene.setup();
  world.scene.three.background = new THREE.Color(options.background);

  const fragments = components.get(OBC.FragmentsManager);
  fragments.init(options.workerUrl); // worker local: nunca unpkg
  world.camera.controls.addEventListener('update', () => fragments.core.update());
  fragments.list.onItemSet.add(({ value: model }) => {
    model.useCamera(world.camera.three);
    world.scene.three.add(model.object);
    fragments.core.update(true);
  });

  const canvas = renderer.three.domElement;
  let contextLostListener: (() => void) | null = null;
  const onContextLost = (event: Event) => {
    event.preventDefault();
    contextLostListener?.();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  let model: FRAGS.FragmentsModel | null = null;
  let allIds: number[] = [];
  const localByGuid = new Map<string, number>();
  const guidByLocal = new Map<number, string>();
  const storeyChildren = new Map<string, Set<number>>();
  const applied = new Map<number, TwinStyleKey>();
  let pulseToken = 0;
  let activePulseId: number | null = null;
  let disposed = false;
  let queue: Promise<unknown> = Promise.resolve();

  /** Las operaciones sobre el modelo se serializan: cambiar de piso o filtro en ráfaga no se pisa. */
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(() => (disposed ? (undefined as T) : task()));
    queue = next.catch(() => undefined);
    return next;
  };

  const highlight = (key: TwinStyleKey | 'PULSE', ids: Set<number>) => {
    if (!model || ids.size === 0) return Promise.resolve();
    const style = key === 'PULSE' ? { color: PULSE_COLOR, opacity: 1, transparent: false } : TWIN_STYLE[key];
    return fragments.highlight(material(style), { [model.modelId]: ids });
  };

  const paintAll = async () => {
    if (!model) return;
    await fragments.resetHighlight();
    const groups = new Map<TwinStyleKey, Set<number>>();
    for (const [id, key] of applied) {
      const group = groups.get(key) ?? new Set<number>();
      group.add(id);
      groups.set(key, group);
    }
    for (const [key, ids] of groups) await highlight(key, ids);
    await fragments.core.update(true);
  };

  const frame = async (box: THREE.Box3, animate: boolean) => {
    const center = box.getCenter(new THREE.Vector3());
    const distance = Math.max(8, box.getSize(new THREE.Vector3()).length() * 0.9);
    await world.camera.controls.setLookAt(
      center.x + distance,
      center.y + distance * 0.7,
      center.z + distance,
      center.x,
      center.y,
      center.z,
      animate,
    );
  };

  /** Si el visor se liberó a mitad de una operación asíncrona, se corta sin tocar el FragmentsManager. */
  const assertAlive = () => {
    if (disposed) throw new Error('disposed');
  };

  const engine: TwinEngine = {
    async load(bytes, onProgress) {
      const loader = components.get(OBC.IfcLoader);
      // autoSetWasm descargaría web-ifc.wasm desde unpkg: se apunta al WASM local.
      await loader.setup({ autoSetWasm: false, wasm: { path: options.wasmPath, absolute: true } });
      assertAlive();
      const loaded = await loader.load(bytes, true, 'gemelo', {
        processData: { progressCallback: (progress) => onProgress?.(Math.min(1, Math.max(0, progress))) },
      });
      assertAlive();
      model = loaded;
      allIds = await loaded.getItemsIdsWithGeometry();
      assertAlive();

      const categories = await loaded.getItemsOfCategories([/IFCBUILDINGSTOREY/]);
      assertAlive();
      const storeyIds = categories['IFCBUILDINGSTOREY'] ?? [];
      const data = await loaded.getItemsData(storeyIds, { attributesDefault: true });
      assertAlive();
      const names = storeyIds.map((_, index) => attributeText(data[index], 'Name') ?? `Piso ${index + 1}`);
      const ids = uniqueStoreyIds(names);
      const storeys: TwinModelInfo['storeys'] = [];
      for (const [index, localId] of storeyIds.entries()) {
        const id = ids[index] ?? `piso-${index + 1}`;
        storeys.push({ id, name: names[index] ?? id });
        const children = await loaded.getItemsChildren([localId]);
        assertAlive();
        storeyChildren.set(id, new Set(children));
      }

      const boxes = await loaded.getBoxes(allIds);
      assertAlive();
      const all = new THREE.Box3();
      for (const box of boxes) all.union(box);
      if (!all.isEmpty()) await frame(all, false);
      assertAlive();
      await fragments.core.update(true);
      return { storeys };
    },

    async resolveElements(guids) {
      if (!model) return new Set();
      const ids = await model.getLocalIdsByGuids([...guids]);
      assertAlive();
      const found = new Set<string>();
      guids.forEach((guid, index) => {
        const id = ids[index];
        if (id === null || id === undefined) return;
        localByGuid.set(guid, id);
        guidByLocal.set(id, guid);
        found.add(guid);
      });
      return found;
    },

    setStatuses(entries) {
      return enqueue(async () => {
        applied.clear();
        for (const [guid, key] of entries) {
          const id = localByGuid.get(guid);
          if (id !== undefined) applied.set(id, key);
        }
        await paintAll();
      });
    },

    setVisibility(visibility) {
      return enqueue(async () => {
        if (!model) return { visible: 0, total: 0 };
        const hiddenNodeIds = new Set<number>();
        for (const guid of visibility.hiddenGuids) {
          const id = localByGuid.get(guid);
          if (id !== undefined) hiddenNodeIds.add(id);
        }
        const storeyIds = visibility.storeyId ? (storeyChildren.get(visibility.storeyId) ?? null) : null;
        const visible = computeVisibleIds({ allIds, hiddenNodeIds, storeyIds });
        await model.setVisible(undefined, false);
        await model.setVisible(visible, true);
        await paintAll(); // por si ocultar/mostrar limpia los colores
        return { visible: visible.length, total: allIds.length };
      });
    },

    async focus(guid, { pulse, animate }) {
      pulseToken += 1;
      const token = pulseToken;
      activePulseId = null;
      if (guid === null || !model) return;
      const id = localByGuid.get(guid);
      if (id === undefined) return;
      const target = model;
      activePulseId = pulse ? id : null;
      const box = await enqueue(async () => (await target.getBoxes([id]))[0]);
      if (token !== pulseToken) return; // otro enfoque lo reemplazó antes de encuadrar
      if (box) await enqueue(() => frame(box, animate));
      if (!pulse) return;
      /** El color vigente se lee en cada paso: `setStatuses` puede cambiarlo mientras dura el pulso. */
      const current = () => applied.get(id) ?? 'UNKNOWN';
      for (let step = 0; step < PULSE_STEPS && token === pulseToken && !disposed; step += 1) {
        await enqueue(() => {
          if (token !== pulseToken) return Promise.resolve();
          return highlight(step % 2 === 0 ? 'PULSE' : current(), new Set([id])).then(() =>
            fragments.core.update(true),
          );
        });
        await sleep(PULSE_INTERVAL_MS);
      }
      // Restaurar siempre con el color VIGENTE (nunca uno capturado antes); si un pulso más nuevo
      // sigue sobre este mismo elemento, ese pulso se encarga de restaurarlo.
      await enqueue(() => {
        if (token !== pulseToken && activePulseId === id) return Promise.resolve();
        return highlight(current(), new Set([id])).then(() => fragments.core.update(true));
      });
    },

    async pick(clientX, clientY) {
      if (!model) return null;
      const hit = await fragments.raycast({
        camera: world.camera.three,
        mouse: new THREE.Vector2(clientX, clientY), // coordenadas de cliente (viewport)
        dom: canvas,
      });
      return hit ? (guidByLocal.get(hit.localId) ?? null) : null;
    },

    onContextLost(listener) {
      contextLostListener = listener;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      pulseToken += 1;
      canvas.removeEventListener('webglcontextlost', onContextLost);
      try {
        renderer.three.forceContextLoss(); // libera el contexto WebGL ya (el navegador limita ~16)
      } catch {
        // el contexto ya estaba perdido
      }
      components.dispose();
      container.replaceChildren();
    },
  };
  return engine;
}

export const createTwinEngine: TwinEngineFactory = async (container, options) => {
  const components = new OBC.Components();
  try {
    return await buildEngine(components, container, options);
  } catch (error) {
    // si la inicialización falla a medias no queda nada vivo (renderer, worker, contexto WebGL)
    components.dispose();
    container.replaceChildren();
    throw error;
  }
};
