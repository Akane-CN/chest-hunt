// The packed sprite atlas, for DOM sprites (the Pixi board loads it separately).
export type Frame = { x: number; y: number; w: number; h: number };
export const atlas: { frames: Record<string, Frame>; w: number; h: number } = { frames: {}, w: 2048, h: 720 };

export async function loadAtlas() {
  const res = await fetch("atlas.json");
  const json = (await res.json()) as { frames: Record<string, { frame: Frame }>; meta: { size: { w: number; h: number } } };
  for (const [k, v] of Object.entries(json.frames)) atlas.frames[k] = v.frame;
  atlas.w = json.meta.size.w;
  atlas.h = json.meta.size.h;
}
