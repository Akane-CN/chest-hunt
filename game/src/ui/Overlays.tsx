import { useStore } from "../store";

export function TooltipView() {
  const tip = useStore((s) => s.tooltip);
  if (!tip) return null;
  const left = Math.max(4, Math.min(640 - 184, tip.x - 90));
  const below = tip.y < 250;
  const style = below ? { left, top: tip.y + 4 } : { left, bottom: 360 - (tip.top ?? tip.y) + 4 };
  return (
    <div className="tooltip" style={style}>
      <div className="tt-title" style={tip.color ? { color: tip.color } : undefined}>
        {tip.title}
      </div>
      {tip.body && <div>{tip.body}</div>}
    </div>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return <div className={`toast ${toast.kind}`}>{toast.text}</div>;
}

export function Modal({ children, onClose, width = 300 }: { children: React.ReactNode; onClose?: () => void; width?: number }) {
  return (
    <div className="modal-back hit" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal panel scroll" style={{ width }}>
        {children}
      </div>
    </div>
  );
}
