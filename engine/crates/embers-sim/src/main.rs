//! Batch simulation: plays many runs with simple bots and prints balance numbers.
//!
//! Usage: embers-sim [runs per row, default 2000]

use embers_core::content::*;
use embers_core::{Action, Event, Phase, Run, Status};
use rayon::prelude::*;

#[derive(Clone, Copy)]
struct Policy {
    name: &'static str,
    stoke: bool,
    shop: bool,
}

/// Settlement the play `mask` would score now, by trying it on a clone.
fn preview(run: &Run, mask: u8) -> Option<u64> {
    let mut trial = run.clone();
    let before = trial.total_settlement;
    trial.apply(Action::Play(mask)).ok()?;
    Some(trial.total_settlement - before)
}

fn best_play(run: &Run) -> (u8, u64) {
    let n = run.hand.len();
    let mut best = (0u8, 0u64);
    for m in 1u16..(1 << n) {
        if m.count_ones() > 5 {
            continue;
        }
        if let Some(s) = preview(run, m as u8) {
            if s > best.1 || best.0 == 0 {
                best = (m as u8, s);
            }
        }
    }
    best
}

fn decide(run: &Run, p: Policy) -> Action {
    match run.phase {
        Phase::Fight => {
            let (mask, score) = best_play(run);
            let need = run.due.saturating_sub(run.settled);
            let per_hand = need / run.hands_left.max(1) as u64;
            if score < per_hand && run.discards_left > 0 && run.hand.len() > 5 {
                // Discard up to five cards not in the best play.
                let mut d = 0u8;
                for i in 0..run.hand.len() {
                    if mask & (1 << i) == 0 && d.count_ones() < 5 {
                        d |= 1 << i;
                    }
                }
                if d != 0 {
                    return Action::Discard(d);
                }
            }
            if p.stoke && score < per_hand && run.pending_stokes < 3 && run.embers >= 8 {
                return Action::Stoke;
            }
            Action::Play(mask)
        }
        Phase::Auction => {
            if p.shop {
                for i in 0..4u8 {
                    if let Some(offer) = run.offers[i as usize] {
                        let fits = match offer {
                            Offer::Page(_) => run.pages.len() < MAX_PAGES,
                            Offer::Arcana(_) => false,
                        };
                        if fits && run.embers >= offer.price() + 8 {
                            return Action::Buy(i);
                        }
                    }
                }
            }
            Action::LeaveAuction
        }
        Phase::Ended => Action::Concede,
    }
}

#[derive(Default, Clone)]
struct Stats {
    runs: u32,
    cleared: u32,
    fights: u64,
    actions: u64,
    embers_end: u64,
    debt_runs: u32,
    /// Per fight: reached, passed cleanly, scraped through.
    reached: [u32; 9],
    clean: [u32; 9],
    scraped: [u32; 9],
}

impl Stats {
    fn add(mut self, o: Stats) -> Stats {
        self.runs += o.runs;
        self.cleared += o.cleared;
        self.fights += o.fights;
        self.actions += o.actions;
        self.embers_end += o.embers_end;
        self.debt_runs += o.debt_runs;
        for i in 0..9 {
            self.reached[i] += o.reached[i];
            self.clean[i] += o.clean[i];
            self.scraped[i] += o.scraped[i];
        }
        self
    }
}

fn one_run(i: u32, loadout: &[u8], p: Policy) -> Stats {
    let mut st = Stats { runs: 1, ..Default::default() };
    let mut seed = [0u8; 32];
    seed[..4].copy_from_slice(&i.to_le_bytes());
    seed[4] = 0xe5;
    let mut run = Run::new(seed, loadout, true).unwrap();
    let mut n = 0u64;
    st.reached[0] = 1;
    while run.status.is_none() && n < 5_000 {
        let a = decide(&run, p);
        if run.apply(a).is_ok() {
            n += 1;
        } else if run.apply(Action::LeaveAuction).is_err() && run.apply(Action::Play(1)).is_err() {
            run.apply(Action::Concede).unwrap();
        }
        for e in run.take_events() {
            if let Event::FightEnded { fight, cleared, .. } = e {
                let f = fight as usize;
                if cleared { st.clean[f] += 1 } else { st.scraped[f] += 1 }
                if f + 1 < 9 { st.reached[f + 1] += 1 }
            }
        }
    }
    let r = run.result().expect("run ended");
    st.cleared = (r.status == Status::Cleared) as u32;
    st.debt_runs = (r.debt > 0) as u32;
    st.fights = r.fights_passed as u64;
    st.actions = n;
    st.embers_end = r.embers as u64;
    st
}

fn simulate(runs: u32, loadout: &[u8], p: Policy) -> Stats {
    (0..runs).into_par_iter().map(|i| one_run(i, loadout, p)).reduce(Stats::default, Stats::add)
}

fn main() {
    let runs: u32 = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(2000);
    let policies = [
        Policy { name: "greedy", stoke: false, shop: false },
        Policy { name: "greedy+stoke", stoke: true, shop: false },
        Policy { name: "greedy+stoke+shop", stoke: true, shop: true },
    ];
    let loadouts: [(&str, &[u8]); 3] = [
        ("no ledger cards", &[]),
        ("L1 L2 L3 (commons)", &[L_STAR_CHART, L_BRASS_COG, L_VIGIL_CANDLE]),
        ("L4 L5 L6 (rare+legendary)", &[L_BOOK_OF_DEAD, L_MIRROR_WRIT, L_NAMELESS]),
    ];
    if std::env::var("SINGLE").is_ok() {
        let p = Policy { name: "greedy+stoke+shop", stoke: true, shop: true };
        let base = simulate(runs, &[], p);
        println!("{runs} runs per row, policy {}", p.name);
        println!("| ledger card | clear | vs none |");
        println!("| --- | --- | --- |");
        let b = 100.0 * base.cleared as f64 / runs as f64;
        println!("| none | {b:.1}% | |");
        for (l, name) in ["L1 Star Chart Fragment", "L2 Brass Gear", "L3 Vigil Candle", "L4 Ledger of the Dead", "L5 Mirrored Contract", "L6 The Nameless Leaf"].iter().enumerate() {
            let s = simulate(runs, &[l as u8], p);
            let c = 100.0 * s.cleared as f64 / runs as f64;
            println!("| {name} | {c:.1}% | {:+.1} |", c - b);
        }
        return;
    }
    println!("{runs} runs per row");
    println!("| policy | loadout | clear | avg fights | avg actions | embers at end | in debt | died at fight 1..9 (% of runs) | scraped at fight 1..9 (% of those reaching) |");
    println!("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    for p in policies {
        for (name, l) in loadouts {
            let s = simulate(runs, l, p);
            let f = runs as f64;
            let died: Vec<String> = (0..9)
                .map(|i| format!("{:.0}", 100.0 * (s.reached[i] - s.clean[i] - s.scraped[i]) as f64 / f))
                .collect();
            let scraped: Vec<String> = (0..9)
                .map(|i| if s.reached[i] == 0 { "-".into() } else { format!("{:.0}", 100.0 * s.scraped[i] as f64 / s.reached[i] as f64) })
                .collect();
            println!(
                "| {} | {} | {:.1}% | {:.2} | {:.0} | {:.1} | {:.0}% | {} | {} |",
                p.name,
                name,
                100.0 * s.cleared as f64 / f,
                s.fights as f64 / f,
                s.actions as f64 / f,
                s.embers_end as f64 / f,
                100.0 * s.debt_runs as f64 / f,
                died.join(" "),
                scraped.join(" ")
            );
        }
    }
}
