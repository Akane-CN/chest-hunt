import { useEffect, useRef } from "react";
import { ARCANA, HAND_ORDER, HAND_TYPES, PAGES, SUIT_NAMES, SUIT_COLOR } from "../content";
import { A } from "../engine";
import { act, clearSelection, concede, discard, exitRun, mask, play, replayStep, setBoard, setReplayPaused, saveProfile, toggleSelect } from "../game";
import { t } from "../i18n";
import { BattleBoard, displayOrder } from "../pixi/board";
import { useStore } from "../store";
import { Auction } from "./Auction";
import { Modal } from "./Overlays";

export function GameScreen({ scale }: { scale: number }) {
  const host = useRef<HTMLDivElement>(null);
  const boardRef = useRef<BattleBoard | null>(null);
  const phase = useStore((s) => s.state?.phase);
  const busy = useStore((s) => s.busy);
  const mode = useStore((s) => s.run?.mode);

  useEffect(() => {
    let dead = false;
    const b = new BattleBoard();
    boardRef.current = b;
    void b.init(host.current!).then(() => {
      if (dead) {
        b.destroy();
        return;
      }
      b.resize(scale);
      setBoard(b);
      const st = useStore.getState().state;
      if (st) b.sync(st);
    });
    return () => {
      dead = true;
      setBoard(null);
      if (b.app.renderer) b.destroy();
      useStore.getState().set({ busy: false });
      boardRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    boardRef.current?.app.renderer && boardRef.current.resize(scale);
  }, [scale]);

  // Keyboard: 1–8 select, Enter play, D discard, S stoke, Esc clear
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (s.modal || s.run?.mode !== "play" || s.state?.phase !== "fight") return;
      if (e.key >= "1" && e.key <= "8") {
        const pos = displayOrder(s.state)[Number(e.key) - 1];
        if (pos !== undefined) toggleSelect(pos);
      }
      else if (e.key === "Enter" || e.key === "p") void play();
      else if (e.key === "d") void discard();
      else if (e.key === "s") void act(A.stoke());
      else if (e.key === "Escape") clearSelection();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  return (
    <>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      <div className="layer" style={{ transform: `scale(${scale})` }}>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {phase === "auction" && !busy && <Auction />}
          {mode === "replay" && <ReplayBar />}
          <GameModals />
        </div>
      </div>
    </>
  );
}

function ReplayBar() {
  const { run, replayPaused, profile } = useStore();
  const lang = profile.lang;
  if (!run) return null;
  return (
    <div className="panel hit row" style={{ position: "absolute", right: 4, top: 4, padding: "3px 6px" }}>
      <span className="orange">
        {t("replaying", lang)} {run.actionIndex}/{run.actionsTotal}
      </span>
      <button className="btn" onClick={() => setReplayPaused(!replayPaused)}>
        {replayPaused ? "▶" : t("pause", lang)}
      </button>
      <button className="btn" disabled={!replayPaused} onClick={() => void replayStep(true)}>
        {t("step", lang)}
      </button>
      <button className="btn" onClick={() => void saveProfile({ speed: profile.speed === 4 ? 1 : ((profile.speed * 2) as 2 | 4) })}>
        ×{profile.speed}
      </button>
      <button className="btn" onClick={exitRun}>
        {t("exit", lang)}
      </button>
    </div>
  );
}

function GameModals() {
  const { modal, set, profile, state, run, go } = useStore();
  const lang = profile.lang;
  if (!modal || !state) return null;
  const close = () => set({ modal: null });

  if (modal.kind === "menu")
    return (
      <Modal onClose={close} width={200}>
        <div className="col" style={{ gap: 6 }}>
          <h2>{t("menu", lang)}</h2>
          <button className="btn wide orange" onClick={close}>
            {t("resume", lang)}
          </button>
          <button className="btn wide" onClick={() => go("codex")}>
            {t("codex", lang)}
          </button>
          <button className="btn wide" onClick={() => go("settings")}>
            {t("settings", lang)}
          </button>
          <button className="btn wide" onClick={exitRun}>
            {lang === "zh" ? "保存并回到标题" : "Save and quit to title"}
          </button>
          {run?.mode === "play" && (
            <button className="btn wide red" onClick={() => set({ modal: { kind: "concede" } })}>
              {t("concede", lang)}
            </button>
          )}
        </div>
      </Modal>
    );

  if (modal.kind === "concede")
    return (
      <Modal onClose={close} width={240}>
        <p>{t("confirm_concede", lang)}</p>
        <div className="row">
          <button className="btn red" onClick={() => void concede()}>
            {t("concede", lang)}
          </button>
          <button className="btn" onClick={close}>
            {t("back", lang)}
          </button>
        </div>
      </Modal>
    );

  if (modal.kind === "info")
    return (
      <Modal onClose={close} width={340}>
        {run?.commission && (
          <p className="orange">
            {t("commission", lang)}: {PAGES[run.commission.card].name[lang]} · {t(PAGES[run.commission.card].rarity, lang)}
          </p>
        )}
        <div className="row">
          <h2 className="grow">{lang === "zh" ? "牌型等级" : "Hand levels"}</h2>
          <button className="btn" onClick={close}>
            {t("close", lang)}
          </button>
        </div>
        <table className="grid">
          <tbody>
            {HAND_ORDER.map((h, i) => (
              <tr key={h}>
                <td>{HAND_TYPES[h][lang]}</td>
                <td className="muted">
                  {t("lv", lang)} {state.hand_levels[i]}
                </td>
                <td>
                  <span style={{ color: "var(--s)" }}>{state.hand_table[i][0]}</span> × <span className="red">{state.hand_table[i][1]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 style={{ marginTop: 6 }}>{lang === "zh" ? "牌组" : "Deck"}</h2>
        <div className="row">
          {state.deck_counts.map((n, i) => (
            <span key={i} style={{ color: SUIT_COLOR[i] }}>
              {SUIT_NAMES[i][lang]} {n}
            </span>
          ))}
          <span className="muted">
            · {lang === "zh" ? "共" : "total"} {state.deck_size} · {lang === "zh" ? "抽牌堆" : "draw pile"} {state.draw_size}
          </span>
        </div>
        <p className="muted" style={{ marginTop: 6 }}>
          {lang === "zh" ? "快捷键：1–8 选牌，Enter 出牌，D 弃牌，S 燃烧，Esc 取消选择" : "Keys: 1–8 select, Enter play, D discard, S stoke, Esc clear"}
        </p>
      </Modal>
    );

  if (modal.kind === "arcana") {
    const id = state.arcana[modal.slot];
    if (id === undefined) return null;
    const a = ARCANA[id];
    const sel = useStore.getState().selected;
    const m = mask(sel);
    const inFight = state.phase === "fight";
    const use = async (param: number, mk = m) => {
      close();
      const code = await act(A.arcana(modal.slot, mk, param));
      if (code === 0) useStore.getState().notify(a.name[lang], "good");
    };
    const blocked = a.inFightOnly && !inFight;
    const needCards = a.target === "card1" ? sel.length !== 1 : a.target === "cards2" || a.target === "cards_suit" ? sel.length < 1 || sel.length > 2 : false;
    return (
      <Modal onClose={close} width={300}>
        <h2>{a.name[lang]}</h2>
        <p>{a.text[lang]}</p>
        {blocked && <p className="red">{t("fight_only", lang)}</p>}
        {!blocked && needCards && <p className="orange">{t("needs_cards", lang)}</p>}
        {!blocked && a.target === "hand_type" && (
          <div className="col" style={{ gap: 2 }}>
            <span className="muted">{t("pick_hand", lang)}</span>
            {HAND_ORDER.map((h, i) => (
              <button key={h} className="btn wide" style={{ textAlign: "left" }} onClick={() => void use(i, 0)}>
                {HAND_TYPES[h][lang]} · {t("lv", lang)} {state.hand_levels[i]} → {state.hand_levels[i] + 1}
              </button>
            ))}
          </div>
        )}
        {!blocked && !needCards && a.target === "cards_suit" && (
          <div className="row">
            <span className="muted">{t("pick_suit", lang)}</span>
            {SUIT_NAMES.map((s, i) => (
              <button key={i} className="btn" style={{ color: SUIT_COLOR[i] }} onClick={() => void use(i)}>
                {s[lang]}
              </button>
            ))}
          </div>
        )}
        {!blocked && !needCards && (a.target === "cards2" || a.target === "card1" || a.target === "none") && (
          <button className="btn orange" onClick={() => void use(0, a.target === "none" ? 0 : m)}>
            {t("use", lang)}
          </button>
        )}
        <div className="row" style={{ marginTop: 6 }}>
          <span className="grow" />
          <button className="btn" onClick={close}>
            {t("close", lang)}
          </button>
        </div>
      </Modal>
    );
  }
  return null;
}

export const pageName = (id: number, lang: "en" | "zh") => PAGES[id].name[lang];
