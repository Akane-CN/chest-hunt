import type { CSSProperties } from "react";
import { atlas } from "./atlas";

/** One atlas frame as a DOM element, scaled by a whole number to stay sharp. */
export function Sprite({ k, scale = 1, style, className, title }: { k: string; scale?: number; style?: CSSProperties; className?: string; title?: string }) {
  const f = atlas.frames[k];
  if (!f) return <div style={{ width: 16 * scale, height: 16 * scale, ...style }} />;
  return (
    <div
      className={`sprite ${className ?? ""}`}
      title={title}
      style={{
        width: f.w * scale,
        height: f.h * scale,
        backgroundImage: "url(atlas.png)",
        backgroundSize: `${atlas.w * scale}px ${atlas.h * scale}px`,
        backgroundPosition: `${-f.x * scale}px ${-f.y * scale}px`,
        ...style,
      }}
    />
  );
}
