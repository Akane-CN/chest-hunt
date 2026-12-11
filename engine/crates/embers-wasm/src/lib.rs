//! WebAssembly interface to the Embers engine.
//!
//! A plain C ABI over linear memory, so no binding generator is needed: the
//! host allocates input buffers with `emb_alloc`, calls a function, and reads
//! output from the pointer it returns, `emb_out_len()` bytes long. Outputs are
//! JSON, except `emb_tape`, which returns the binary tape.
//!
//! Actions are passed in their tape encoding (RULES §13), so the game and the
//! tape share one format.

use std::cell::RefCell;
use std::fmt::Write;

use embers_core::content::{collector, hand_base, Collector, Offer};
use embers_core::{decode_action, ruleset_hash, Action, Error, Event, Phase, Run, Status, Tape, TapeError};

struct Game {
    run: Run,
    tape: Tape,
}

thread_local! {
    static GAMES: RefCell<Vec<Option<Game>>> = const { RefCell::new(Vec::new()) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn out(bytes: Vec<u8>) -> *const u8 {
    OUT.with(|o| {
        *o.borrow_mut() = bytes;
        o.borrow().as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn emb_out_len() -> usize {
    OUT.with(|o| o.borrow().len())
}

#[no_mangle]
pub extern "C" fn emb_alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `p` must come from `emb_alloc(len)`.
#[no_mangle]
pub unsafe extern "C" fn emb_free(p: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(p, 0, len.max(1)));
}

unsafe fn slice<'a>(p: *const u8, len: usize) -> &'a [u8] {
    if len == 0 {
        &[]
    } else {
        std::slice::from_raw_parts(p, len)
    }
}

fn with_game<R>(h: u32, f: impl FnOnce(&mut Game) -> R) -> Option<R> {
    GAMES.with(|g| g.borrow_mut().get_mut(h as usize).and_then(|x| x.as_mut()).map(f))
}

/// Starts a run. `block_hash` is 32 bytes, `out_point` 36 bytes (RULES §12).
/// Returns a handle, or -1 if the loadout is invalid.
///
/// # Safety
/// The pointers must be valid for the given lengths.
#[no_mangle]
pub unsafe extern "C" fn emb_new(block_hash: *const u8, out_point: *const u8, loadout: *const u8, n: usize) -> i32 {
    let mut bh = [0u8; 32];
    bh.copy_from_slice(slice(block_hash, 32));
    let mut op = [0u8; 36];
    op.copy_from_slice(slice(out_point, 36));
    let loadout = slice(loadout, n).to_vec();
    let tape = Tape {
        version: embers_core::content::RULES_VERSION,
        ruleset: ruleset_hash(),
        block_hash: bh,
        out_point: op,
        loadout: loadout.clone(),
        actions: Vec::new(),
    };
    match Run::new(tape.seed(), &loadout, true) {
        Ok(run) => GAMES.with(|g| {
            let mut g = g.borrow_mut();
            g.push(Some(Game { run, tape }));
            (g.len() - 1) as i32
        }),
        Err(_) => -1,
    }
}

#[no_mangle]
pub extern "C" fn emb_drop(h: u32) {
    GAMES.with(|g| {
        if let Some(slot) = g.borrow_mut().get_mut(h as usize) {
            *slot = None;
        }
    });
}

fn error_code(e: Error) -> i32 {
    match e {
        Error::RunEnded => 1,
        Error::WrongPhase => 2,
        Error::BadSelection => 3,
        Error::LimitReached => 4,
        Error::CannotAfford => 5,
        Error::BadSlot => 6,
        Error::BadParam => 7,
        Error::BadLoadout => 8,
    }
}

/// Applies one tape-encoded action. 0 on success, otherwise an error code
/// (1 run ended, 2 wrong phase, 3 bad selection, 4 limit reached, 5 cannot
/// afford, 6 bad slot, 7 bad parameter, 9 undecodable, 10 no such game).
///
/// # Safety
/// `p` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn emb_apply(h: u32, p: *const u8, len: usize) -> i32 {
    let bytes = slice(p, len);
    let Ok((action, used)) = decode_action(bytes) else { return 9 };
    if used != len {
        return 9;
    }
    with_game(h, |g| match g.run.apply(action) {
        Ok(()) => {
            g.tape.actions.push(action);
            0
        }
        Err(e) => error_code(e),
    })
    .unwrap_or(10)
}

fn hand_name(t: u8) -> &'static str {
    ["high_card", "pair", "two_pair", "three", "straight", "flush", "full_house", "four", "straight_flush"][t as usize]
}

fn offer_json(s: &mut String, o: &Option<Offer>) {
    match o {
        None => s.push_str("null"),
        Some(Offer::Page(p)) => write!(s, "{{\"kind\":\"page\",\"id\":{},\"price\":{}}}", p, o.unwrap().price()).unwrap(),
        Some(Offer::Arcana(a)) => write!(s, "{{\"kind\":\"arcana\",\"id\":{},\"price\":{}}}", a, o.unwrap().price()).unwrap(),
    }
}

fn list<T: std::fmt::Display>(s: &mut String, items: impl IntoIterator<Item = T>) {
    s.push('[');
    for (i, x) in items.into_iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        write!(s, "{x}").unwrap();
    }
    s.push(']');
}

fn status_name(st: Status) -> &'static str {
    match st {
        Status::Cleared => "cleared",
        Status::Extinguished => "extinguished",
        Status::Conceded => "conceded",
    }
}

fn state_json(run: &Run) -> String {
    let mut s = String::with_capacity(2048);
    let phase = match run.phase {
        Phase::Fight => "fight",
        Phase::Auction => "auction",
        Phase::Ended => "ended",
    };
    let (kind, warden) = match run.collector() {
        Collector::Minor => ("minor", -1),
        Collector::Major => ("major", -1),
        Collector::Warden(w) => ("warden", w as i32),
    };
    write!(
        s,
        "{{\"phase\":\"{phase}\",\"status\":{},\"fight\":{},\"collector\":\"{kind}\",\"warden\":{warden},\"embers\":{},\"debt\":{},\"due\":{},\"settled\":{},\"hands_left\":{},\"discards_left\":{},\"pending_stokes\":{},\"stoke_cost\":{},\"reroll_cost\":{},\"rakes_used\":{},\"extra_hand_used\":{},\"stokes_total\":{},\"total_settlement\":{},\"fights_passed\":{},\"draw_size\":{},\"deck_size\":{},\"polluted\":{},",
        run.status.map(|x| format!("\"{}\"", status_name(x))).unwrap_or_else(|| "null".into()),
        run.fight,
        run.embers,
        run.debt,
        run.due,
        run.settled,
        run.hands_left,
        run.discards_left,
        run.pending_stokes,
        run.stoke_cost(),
        run.reroll_cost(),
        run.rakes_used(),
        run.extra_hand_used(),
        run.stokes_total,
        run.total_settlement,
        run.fights_passed,
        run.draw_len(),
        run.deck.len(),
        run.polluted.map(|p| p.to_string()).unwrap_or_else(|| "null".into()),
    )
    .unwrap();
    s.push_str("\"hand\":[");
    for (i, id) in run.hand.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        let c = run.card(*id).unwrap();
        write!(s, "{{\"id\":{},\"suit\":{},\"rank\":{},\"seal\":{}}}", c.id, c.suit, c.rank, c.seal).unwrap();
    }
    s.push_str("],\"pages\":");
    list(&mut s, run.pages.iter());
    s.push_str(",\"arcana\":");
    list(&mut s, run.arcana.iter());
    s.push_str(",\"offers\":[");
    for (i, o) in run.offers.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        offer_json(&mut s, o);
    }
    s.push_str("],\"hand_levels\":");
    list(&mut s, run.hand_levels.iter());
    s.push_str(",\"hand_table\":[");
    for t in 0..9u8 {
        if t > 0 {
            s.push(',');
        }
        let (c, m) = hand_base(embers_core::HandType::from_u8(t).unwrap(), run.hand_levels[t as usize]);
        write!(s, "[{c},{m}]").unwrap();
    }
    s.push_str("],\"deck_counts\":[");
    for suit in 0..4u8 {
        if suit > 0 {
            s.push(',');
        }
        let n = run.deck.iter().filter(|c| c.suit == suit).count();
        write!(s, "{n}").unwrap();
    }
    s.push_str("]}");
    s
}

fn event_json(s: &mut String, e: &Event) {
    match e {
        Event::FightStarted { fight, due, debt, polluted } => write!(
            s,
            "{{\"type\":\"fight_started\",\"fight\":{fight},\"due\":{due},\"debt\":{debt},\"polluted\":{}}}",
            polluted.map(|p| p.to_string()).unwrap_or_else(|| "null".into())
        ),
        Event::Drawn { cards } => {
            s.push_str("{\"type\":\"drawn\",\"cards\":");
            list(s, cards.iter());
            s.push('}');
            Ok(())
        }
        Event::Stoked { count, cost } => write!(s, "{{\"type\":\"stoked\",\"count\":{count},\"cost\":{cost}}}"),
        Event::CardScored { card, chips, mult } => write!(s, "{{\"type\":\"card_scored\",\"card\":{card},\"chips\":{chips},\"mult\":{mult}}}"),
        Event::PageFired { slot, page, chips, mult } => write!(
            s,
            "{{\"type\":\"page_fired\",\"slot\":{slot},\"page\":{page},\"chips\":{chips},\"mult\":{mult}}}"
        ),
        Event::HandScored { hand, chips, mult, settlement, settled } => write!(
            s,
            "{{\"type\":\"hand_scored\",\"hand\":\"{}\",\"chips\":{chips},\"mult\":{mult},\"settlement\":{settlement},\"settled\":{settled}}}",
            hand_name(*hand as u8)
        ),
        Event::GlassShattered { card } => write!(s, "{{\"type\":\"glass_shattered\",\"card\":{card}}}"),
        Event::Discarded { cards } => {
            s.push_str("{\"type\":\"discarded\",\"cards\":");
            list(s, cards.iter());
            s.push('}');
            Ok(())
        }
        Event::EmbersChanged { embers, debt } => write!(s, "{{\"type\":\"embers_changed\",\"embers\":{embers},\"debt\":{debt}}}"),
        Event::FightEnded { fight, cleared, reward } => write!(
            s,
            "{{\"type\":\"fight_ended\",\"fight\":{fight},\"cleared\":{cleared},\"reward\":{reward}}}"
        ),
        Event::AuctionOpened { offers } => {
            s.push_str("{\"type\":\"auction_opened\",\"offers\":[");
            for (i, o) in offers.iter().enumerate() {
                if i > 0 {
                    s.push(',');
                }
                offer_json(s, o);
            }
            s.push_str("]}");
            Ok(())
        }
        Event::RunEnded { status } => write!(s, "{{\"type\":\"run_ended\",\"status\":\"{}\"}}", status_name(*status)),
    }
    .unwrap();
}

fn events_json(events: &[Event]) -> String {
    let mut s = String::from("[");
    for (i, e) in events.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        event_json(&mut s, e);
    }
    s.push(']');
    s
}

#[no_mangle]
pub extern "C" fn emb_state(h: u32) -> *const u8 {
    let json = with_game(h, |g| state_json(&g.run)).unwrap_or_else(|| "null".into());
    out(json.into_bytes())
}

/// Events since the last call, as a JSON array.
#[no_mangle]
pub extern "C" fn emb_events(h: u32) -> *const u8 {
    let json = with_game(h, |g| events_json(&g.run.take_events())).unwrap_or_else(|| "[]".into());
    out(json.into_bytes())
}

/// What playing `mask` would score now, without playing it: a JSON object with
/// the hand type and the scoring cards, or null if the play is not legal.
#[no_mangle]
pub extern "C" fn emb_preview(h: u32, mask: u8) -> *const u8 {
    let json = with_game(h, |g| {
        let mut trial = g.run.clone();
        trial.take_events();
        if trial.apply(Action::Play(mask)).is_err() {
            return "null".to_string();
        }
        let events = trial.take_events();
        let scored: Vec<u16> = events
            .iter()
            .filter_map(|e| if let Event::CardScored { card, .. } = e { Some(*card) } else { None })
            .collect();
        events
            .iter()
            .find_map(|e| match e {
                Event::HandScored { hand, chips, mult, settlement, .. } => {
                    let mut s = format!(
                        "{{\"hand\":\"{}\",\"chips\":{chips},\"mult\":{mult},\"settlement\":{settlement},\"scoring\":",
                        hand_name(*hand as u8)
                    );
                    let mut uniq = scored.clone();
                    uniq.dedup();
                    list(&mut s, uniq.iter());
                    s.push('}');
                    Some(s)
                }
                _ => None,
            })
            .unwrap_or_else(|| "null".into())
    })
    .unwrap_or_else(|| "null".into());
    out(json.into_bytes())
}

/// The run's tape so far, binary.
#[no_mangle]
pub extern "C" fn emb_tape(h: u32) -> *const u8 {
    out(with_game(h, |g| g.tape.encode()).unwrap_or_default())
}

/// The run result as JSON, or null while the run goes on.
#[no_mangle]
pub extern "C" fn emb_result(h: u32) -> *const u8 {
    let json = with_game(h, |g| match g.run.result() {
        None => "null".to_string(),
        Some(r) => format!(
            "{{\"status\":\"{}\",\"fights_passed\":{},\"embers\":{},\"debt\":{},\"total_settlement\":{},\"state_hash\":\"{}\"}}",
            status_name(r.status),
            r.fights_passed,
            r.embers,
            r.debt,
            r.total_settlement,
            hex(&r.state_hash)
        ),
    })
    .unwrap_or_else(|| "null".into());
    out(json.into_bytes())
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn tape_error(e: TapeError) -> String {
    format!("{e:?}")
}

/// Decodes a tape: header fields and each action's bytes, for step-by-step replay.
///
/// # Safety
/// `p` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn emb_decode_tape(p: *const u8, len: usize) -> *const u8 {
    let json = match Tape::decode(slice(p, len)) {
        Err(e) => format!("{{\"error\":\"{}\"}}", tape_error(e)),
        Ok(t) => {
            let mut s = format!(
                "{{\"version\":{},\"ruleset\":\"{}\",\"ruleset_ok\":{},\"block_hash\":\"{}\",\"out_point\":\"{}\",\"loadout\":",
                t.version,
                hex(&t.ruleset),
                t.ruleset == ruleset_hash(),
                hex(&t.block_hash),
                hex(&t.out_point)
            );
            list(&mut s, t.loadout.iter());
            s.push_str(",\"actions\":[");
            for (i, a) in t.actions.iter().enumerate() {
                if i > 0 {
                    s.push(',');
                }
                let mut b = Vec::new();
                a.encode(&mut b);
                list(&mut s, b.iter());
            }
            s.push_str("]}");
            s
        }
    };
    out(json.into_bytes())
}

/// Verifies a whole tape, as the chain would: JSON result or error.
///
/// # Safety
/// `p` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn emb_verify_tape(p: *const u8, len: usize) -> *const u8 {
    let json = match Tape::decode(slice(p, len)).and_then(|t| embers_core::replay(&t)) {
        Err(e) => format!("{{\"ok\":false,\"error\":\"{}\"}}", tape_error(e)),
        Ok(r) => format!(
            "{{\"ok\":true,\"status\":\"{}\",\"fights_passed\":{},\"embers\":{},\"debt\":{},\"total_settlement\":{},\"state_hash\":\"{}\"}}",
            status_name(r.status),
            r.fights_passed,
            r.embers,
            r.debt,
            r.total_settlement,
            hex(&r.state_hash)
        ),
    };
    out(json.into_bytes())
}

/// Static content for the UI: dues of every fight before modifiers.
#[no_mangle]
pub extern "C" fn emb_content() -> *const u8 {
    let mut s = String::from("{\"dues\":");
    list(&mut s, embers_core::content::DUES.iter());
    s.push_str(",\"collectors\":[");
    for f in 0..9u8 {
        if f > 0 {
            s.push(',');
        }
        let name = match collector(f) {
            Collector::Minor => "\"minor\"".to_string(),
            Collector::Major => "\"major\"".to_string(),
            Collector::Warden(w) => format!("\"warden{w}\""),
        };
        s.push_str(&name);
    }
    write!(s, "],\"rules_version\":{}}}", embers_core::content::RULES_VERSION).unwrap();
    out(s.into_bytes())
}

/// The result cell data a run cell and its tape must produce (RULES §14), as
/// hex: `{"data":"…"}`, or `{"error":"…"}`. `out_point` is 36 bytes.
///
/// # Safety
/// The pointers must be valid for the given lengths.
#[no_mangle]
pub unsafe extern "C" fn emb_result_cell(run: *const u8, run_len: usize, out_point: *const u8, tape: *const u8, tape_len: usize) -> *const u8 {
    let json = (|| {
        let cell = embers_core::RunCell::decode(slice(run, run_len)).map_err(|e| format!("run cell: {e:?}"))?;
        let mut op = [0u8; 36];
        op.copy_from_slice(slice(out_point, 36));
        let tape_bytes = slice(tape, tape_len);
        let t = Tape::decode(tape_bytes).map_err(tape_error)?;
        let r = embers_core::replay(&t).map_err(tape_error)?;
        let data = cell.result_data(&op, &t.seed(), &r, &embers_core::rng::blake2b256(&[tape_bytes]));
        Ok::<String, String>(format!("{{\"data\":\"{}\"}}", hex(&data)))
    })()
    .unwrap_or_else(|e| format!("{{\"error\":\"{e}\"}}"));
    out(json.into_bytes())
}

/// The run's commission: the Ledger card (0–5) drawn from its seed, or -1.
#[no_mangle]
pub extern "C" fn emb_commission(h: u32) -> i32 {
    with_game(h, |g| embers_core::cells::commission(&g.tape.seed()) as i32).unwrap_or(-1)
}

/// What a result cell pays (RULES §14), from its data:
/// `{"token":t,"amount":n}`, `null`, or `{"error":"…"}`.
///
/// # Safety
/// `p` must be valid for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn emb_payout(p: *const u8, len: usize) -> *const u8 {
    let json = match embers_core::ResultCell::decode(slice(p, len)) {
        Err(e) => format!("{{\"error\":\"{e:?}\"}}"),
        Ok(r) => match embers_core::cells::payout(&r) {
            Some((t, n)) => format!("{{\"token\":{t},\"amount\":{n},\"commission\":{},\"status\":{},\"fights_passed\":{},\"debt\":{}}}", r.commission, r.status, r.fights_passed, r.debt),
            None => "null".to_string(),
        },
    };
    out(json.into_bytes())
}
