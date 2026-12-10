import { ARCANA, COLLECTORS, PAGES, type Lang } from "../content";
import { A, type Offer } from "../engine";
import { act, getEngine } from "../game";
import { t } from "../i18n";
import { useStore } from "../store";
import { Sprite } from "./Sprite";

const RARITY_COLOR = { common: "var(--b)", rare: "var(--t)", legendary: "var(--v)" };

function lot(o: NonNullable<Offer>, lang: Lang) {
  if (o.kind === "page") {
    const p = PAGES[o.id];
    return { key: p.key, name: p.name[lang], text: p.text[lang], tag: `${lang === "zh" ? "借页" : "Page"} · ${t(p.rarity, lang)}`, color: RARITY_COLOR[p.rarity] };
  }
  const a = ARCANA[o.id];
  return { key: a.key, name: a.name[lang], text: a.text[lang], tag: lang === "zh" ? "秘术 · 一次性" : "Arcana · single use", color: "var(--v)" };
}

export function Auction() {
  const { state, profile, run, set } = useStore();
  if (!state) return null;
  const lang = profile.lang;
  const replay = run?.mode === "replay";
  const next = state.fight + 1;
  const content = getEngine().content();
  const nextId = content.collectors[next] ?? "minor";
  const ledgerCount = state.pages.filter((p) => p < 6).length;
  const nextDue = Math.floor((content.dues[next] * (100 + 5 * ledgerCount)) / 100);
  const nc = COLLECTORS[nextId];

  return (
    <div className="hit" style={{ position: "absolute", inset: 0, padding: "10px 14px", pointerEvents: replay ? "none" : "auto" }}>
      <div className="row">
        <h1>{t("auction", lang)}</h1>
        <span className="grow" />
        <Sprite k="icons/embers-16.png" />
        <span className="big orange">{state.embers}</span>
        <Sprite k="icons/debt-16.png" style={{ marginLeft: 8 }} />
        <span className="big red">{state.debt}</span>
      </div>
      <div className="muted" style={{ marginTop: 2 }}>
        {t("next_collector", lang)}: <span className="gold">{nc.name[lang]}</span> · {t("due", lang)} ≈ {nextDue.toLocaleString("en-US")}
        {nextId.startsWith("warden") && <span className="red"> · {nc.rule[lang]}</span>}
        {state.debt > 0 && (
          <span className="red">
            {" "}
            · {lang === "zh" ? `债务开场 +${Math.ceil(state.debt / 5)} 利息` : `debt grows by ${Math.ceil(state.debt / 5)} at the next fight`}
          </span>
        )}
      </div>

      <div className="row" style={{ marginTop: 8, gap: 8, alignItems: "stretch" }}>
        {state.offers.map((o, i) => {
          if (!o)
            return (
              <div key={i} className="panel plain col" style={{ width: 146, height: 150, alignItems: "center", justifyContent: "center" }}>
                <span className="muted">{t("sold", lang)}</span>
              </div>
            );
          const l = lot(o, lang);
          const full = o.kind === "page" ? state.pages.length >= 5 : state.arcana.length >= 2;
          return (
            <div key={i} className="panel col" style={{ width: 146, height: 150, borderColor: l.color }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <Sprite k={l.key} scale={o.kind === "page" && o.id < 6 ? 1 : 2} />
                <div className="col" style={{ gap: 1 }}>
                  <span style={{ color: l.color }}>{l.name}</span>
                  <span className="muted">{l.tag}</span>
                </div>
              </div>
              <div className="grow" style={{ marginTop: 2 }}>
                {l.text}
              </div>
              <button className="btn orange wide" disabled={full} onClick={() => void act(A.buy(i))}>
                {full ? (lang === "zh" ? "位置已满" : "No room") : `${t("buy", lang)} · ${o.price} E`}
              </button>
            </div>
          );
        })}
      </div>

      <div className="row" style={{ marginTop: 8, alignItems: "stretch", gap: 8 }}>
        <div className="panel plain" style={{ width: 300 }}>
          <h2>
            {t("your_pages", lang)} {state.pages.length}/5
          </h2>
          <div className="row" style={{ marginTop: 3, gap: 4 }}>
            {[0, 1, 2, 3, 4].map((i) => {
              const id = state.pages[i];
              const p = id !== undefined ? PAGES[id] : null;
              return (
                <div key={i} className="col" style={{ width: 54, alignItems: "center", gap: 2 }}>
                  <div
                    style={{ width: 40, height: 40, border: `1px solid ${p ? (p.ledger ? RARITY_COLOR[p.rarity] : "var(--w)") : "var(--g)"}`, background: "var(--k)", display: "flex", alignItems: "center", justifyContent: "center" }}
                    onPointerEnter={(e) => {
                      if (!p) return;
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      void r;
                      set({ tooltip: { x: 24 + i * 58 + 20, y: 999, top: 238, title: p.name[lang], body: p.text[lang] + (p.ledger ? `\n${t("ledger_locked", lang)}` : "") } });
                    }}
                    onPointerLeave={() => set({ tooltip: null })}
                  >
                    {p && (p.ledger ? <Sprite k={p.art} style={{ transform: "scale(0.5)" }} /> : <Sprite k={p.key} />)}
                  </div>
                  {p && (
                    <div className="row" style={{ gap: 1 }}>
                      <button className="btn" style={{ padding: "1px 3px" }} disabled={i === 0} onClick={() => void act(A.reorder(i, i - 1))}>
                        ◀
                      </button>
                      {!p.ledger && (
                        <button className="btn" style={{ padding: "1px 3px" }} title={`${t("sell", lang)} +${Math.floor(p.price / 2)}E`} onClick={() => void act(A.sell(i))}>
                          {Math.floor(p.price / 2)}E
                        </button>
                      )}
                      <button className="btn" style={{ padding: "1px 3px" }} disabled={i === state.pages.length - 1} onClick={() => void act(A.reorder(i, i + 1))}>
                        ▶
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="muted" style={{ marginTop: 2 }}>
            {lang === "zh" ? "页位从左到右依次结算 · 中间按钮卖出借页" : "Pages resolve left to right · middle button sells a page"}
          </div>
        </div>
        <div className="panel plain" style={{ width: 118 }}>
          <h2>{t("your_arcana", lang)}</h2>
          <div className="col" style={{ marginTop: 3 }}>
            {[0, 1].map((i) => {
              const id = state.arcana[i];
              if (id === undefined)
                return (
                  <span key={i} className="muted">
                    — {t("empty", lang)}
                  </span>
                );
              const a = ARCANA[id];
              return (
                <div key={i} className="row" style={{ gap: 4 }}>
                  <Sprite k={a.key} />
                  <button className="btn" onClick={() => set({ modal: { kind: "arcana", slot: i } })}>
                    {a.name[lang]}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <div className="col grow" style={{ gap: 4 }}>
          <button className="btn" onClick={() => void act(A.reroll())}>
            {t("reroll", lang)} · {state.reroll_cost} E
          </button>
          <button className="btn" disabled={state.debt === 0 || state.embers === 0} onClick={() => void act(A.repay(1))}>
            {t("repay", lang)}
          </button>
          <button className="btn" disabled={state.debt === 0 || state.embers === 0} onClick={() => void act(A.repay(Math.min(state.debt, state.embers)))}>
            {t("repay_all", lang)}
          </button>
          <span className="grow" />
          <button className="btn red" style={{ padding: "8px 6px" }} onClick={() => void act(A.leave())}>
            {t("leave", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}
