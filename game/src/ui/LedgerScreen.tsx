import { useState } from "react";
import { PAGES } from "../content";
import { craft, drawCommission, newRun } from "../game";
import { t } from "../i18n";
import { owned, useStore } from "../store";
import { Sprite } from "./Sprite";

const RARITY_COLOR = { common: "var(--b)", rare: "var(--t)", legendary: "var(--v)" };

export function LedgerScreen() {
  const { profile, go, notify } = useStore();
  const lang = profile.lang;
  const [picked, setPicked] = useState<number[]>([]);
  const [commission] = useState(drawCommission);
  const [hover, setHover] = useState<number | null>(null);
  const info = PAGES[hover ?? commission.card];

  const toggle = (id: number) => {
    if (owned(profile, id) <= 0) return;
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id].sort()));
  };
  const comm = PAGES[commission.card];
  const lower = comm.rarity === "legendary" ? t("rare", lang) : comm.rarity === "rare" ? t("common", lang) : `3 ${t("shard", lang)}`;

  return (
    <div className="screen dim" style={{ backgroundImage: "url(bg/night-1.png)" }}>
      <div className="row">
        <h1>{t("ledger", lang)}</h1>
        <span className="grow" />
        <span className="muted">
          {t("shards", lang)} {profile.shards}
        </span>
        <button
          className="btn"
          disabled={profile.shards < 5}
          onClick={async () => {
            const c = await craft();
            if (c !== undefined) notify(`${t("received", lang)}: ${PAGES[c].name[lang]}`, "good");
          }}
        >
          {t("craft", lang)}
        </button>
        <button className="btn" onClick={() => go("title")}>
          {t("back", lang)}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 4 }}>
        {t("loadout_hint", lang)}
        {profile.unlockAll && <span className="orange"> · {t("unlock_all", lang)}</span>}
      </p>
      <div className="row" style={{ gap: 6, marginTop: 6 }}>
        {PAGES.slice(0, 6).map((p, id) => {
          const n = owned(profile, id);
          const on = picked.includes(id);
          return (
            <div
              key={id}
              className={`card-pick ${on ? "on" : ""} ${n <= 0 ? "off" : ""}`}
              onClick={() => toggle(id)}
              onPointerEnter={() => setHover(id)}
              onPointerLeave={() => setHover(null)}
            >
              <Sprite k={p.key} />
              <span className="badge">{n > 0 ? `×${n}` : t("not_owned", lang)}</span>
            </div>
          );
        })}
      </div>
      <div className="row" style={{ marginTop: 8, alignItems: "stretch", gap: 8 }}>
        <div className="panel plain" style={{ width: 300, height: 96 }}>
          <h2 style={{ color: RARITY_COLOR[info.rarity] }}>
            {info.name[lang]} · {t(info.rarity, lang)}
          </h2>
          <p>{info.text[lang]}</p>
          <p className="muted">
            {lang === "zh" ? "携带" : "Bringing"} {picked.length}/3 · {lang === "zh" ? "账额" : "Dues"} +{picked.length * 5}%
          </p>
        </div>
        <div className="panel" style={{ flex: 1, height: 96 }}>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <Sprite k={comm.art} style={{ border: `1px solid ${RARITY_COLOR[comm.rarity]}` }} />
            <div className="col" style={{ gap: 2 }}>
              <h2>{t("commission", lang)}</h2>
              <div>
                {t("comm_full", lang)}: <span style={{ color: RARITY_COLOR[comm.rarity] }}>{comm.name[lang]}</span>
              </div>
              <div className="muted">
                {t("comm_debt", lang)}: {lower}
              </div>
              <div className="muted">
                {t("comm_night", lang)}: 1 {t("shard", lang)}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <span className="muted grow">
          {t("seed_source", lang)}: {t("seed_sim", lang)}
        </span>
        <button className="btn orange" style={{ padding: "6px 18px" }} onClick={() => newRun(picked, commission)}>
          {t("begin", lang)}
        </button>
      </div>
    </div>
  );
}
