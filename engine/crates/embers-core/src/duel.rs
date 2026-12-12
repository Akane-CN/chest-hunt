//! Same-seed duels with staked Ledger cards (RULES §14): cell layouts and the
//! ranking. Shared by the `embers-duel` script, its tests and the browser.
//!
//! A duel lives in one **duel cell** (type `embers-duel`, lock `embers-duel` with
//! a zero owner, so the type script alone decides). Stakes are xUDT token cells
//! locked by `embers-duel` with the staker's lock hash as owner: they move only
//! in a transaction that spends the duel cell, which checks every stake.
//!
//! 1. **Offer** (kind 0x10): A stakes `amount` of a token and names the stake
//!    B must put up, and optionally who B is.
//! 2. **Accept**: B turns the offer into a **match** (kind 0x11) and stakes.
//!    The block that commits the match cell and its out point are the seed both
//!    players play: the same deck, the same auctions.
//! 3. **Commit**: each player posts `blake2b(player ‖ salt ‖ tape)`. Nobody can
//!    copy a tape they have not seen.
//! 4. **Reveal**, once both have committed (or the commit window is over): the
//!    salt and the tape; the script replays it and records the result.
//! 5. **Resolve**: once both revealed, or after the reveal window, the winner
//!    takes both stakes. Ranking: cleared first, then total settlement, then
//!    Embers left; a tie, or nobody revealed, returns each stake.
//!
//! Offer and match data:
//!
//! | bytes | field |
//! | --- | --- |
//! | 1 | kind: 0x10 offer, 0x11 match |
//! | 1 | rules version |
//! | 4 | commit window, seconds (u32 LE) |
//! | 4 | reveal window, seconds |
//! | 53 | side A: lock hash 32, token 1, amount u128 16, loadout count 1, loadout 3 |
//! | 53 | side B (an offer: lock hash zero for anyone, loadout empty) |
//!
//! A match adds:
//!
//! | bytes | field |
//! | --- | --- |
//! | 1 | origin set (0 until the first commit or close) |
//! | 32 | origin block hash: the block that committed the match cell |
//! | 36 | origin out point: the match cell as accepted |
//! | 8 | origin timestamp, ms |
//! | 1 | phase: 0 commit, 1 reveal |
//! | 47 | entry A: commit 32, revealed 1, status 1, fights 1, Embers u32, settlement u64 |
//! | 47 | entry B |

use alloc::vec::Vec;

use crate::content::{MAX_LOADOUT, RULES_VERSION};
use crate::rng::blake2b256;
use crate::run::{RunResult, Status};
use crate::cells::{CellError, LEDGER_KINDS, TOKENS};

pub const KIND_OFFER: u8 = 0x10;
pub const KIND_MATCH: u8 = 0x11;
pub const SIDE_LEN: usize = 53;
pub const OFFER_LEN: usize = 10 + 2 * SIDE_LEN;
pub const ENTRY_LEN: usize = 47;
pub const MATCH_LEN: usize = OFFER_LEN + 1 + 32 + 36 + 8 + 1 + 2 * ENTRY_LEN;
pub const MIN_WINDOW: u32 = 60;
pub const MAX_WINDOW: u32 = 7 * 24 * 3600;

/// Witness actions on a match (the first byte of the duel input's `input_type`).
pub const ACT_COMMIT: u8 = 1;
pub const ACT_CLOSE: u8 = 2;
pub const ACT_REVEAL: u8 = 3;

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Side {
    pub lock_hash: [u8; 32],
    pub token: u8,
    pub amount: u128,
    pub loadout: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct Entry {
    pub commit: [u8; 32],
    pub revealed: bool,
    pub status: u8,
    pub fights: u8,
    pub embers: u32,
    pub settlement: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Duel {
    pub matched: bool,
    pub rules_version: u8,
    pub commit_window: u32,
    pub reveal_window: u32,
    pub sides: [Side; 2],
    pub origin_set: bool,
    pub origin_block: [u8; 32],
    pub origin_out_point: [u8; 36],
    pub origin_ms: u64,
    /// 0 commit, 1 reveal.
    pub phase: u8,
    pub entries: [Entry; 2],
}

impl Default for Duel {
    fn default() -> Self {
        Duel {
            matched: false,
            rules_version: RULES_VERSION,
            commit_window: 0,
            reveal_window: 0,
            sides: Default::default(),
            origin_set: false,
            origin_block: [0; 32],
            origin_out_point: [0; 36],
            origin_ms: 0,
            phase: 0,
            entries: Default::default(),
        }
    }
}

fn valid_loadout(l: &[u8]) -> bool {
    l.len() <= MAX_LOADOUT && l.iter().enumerate().all(|(i, x)| *x < LEDGER_KINDS && !l[..i].contains(x))
}

impl Side {
    fn encode(&self, out: &mut Vec<u8>) {
        out.extend_from_slice(&self.lock_hash);
        out.push(self.token);
        out.extend_from_slice(&self.amount.to_le_bytes());
        out.push(self.loadout.len() as u8);
        let mut l = [0u8; 3];
        l[..self.loadout.len()].copy_from_slice(&self.loadout);
        out.extend_from_slice(&l);
    }

    fn decode(b: &[u8]) -> Result<Side, CellError> {
        let mut lock_hash = [0u8; 32];
        lock_hash.copy_from_slice(&b[..32]);
        let token = b[32];
        let amount = u128::from_le_bytes(b[33..49].try_into().unwrap());
        let n = b[49] as usize;
        if n > MAX_LOADOUT {
            return Err(CellError::BadLoadout);
        }
        if b[50 + n..53].iter().any(|x| *x != 0) {
            return Err(CellError::BadField);
        }
        let loadout = b[50..50 + n].to_vec();
        if !valid_loadout(&loadout) {
            return Err(CellError::BadLoadout);
        }
        if token >= TOKENS || amount == 0 {
            return Err(CellError::BadField);
        }
        Ok(Side { lock_hash, token, amount, loadout })
    }
}

impl Entry {
    fn encode(&self, out: &mut Vec<u8>) {
        out.extend_from_slice(&self.commit);
        out.push(self.revealed as u8);
        out.push(self.status);
        out.push(self.fights);
        out.extend_from_slice(&self.embers.to_le_bytes());
        out.extend_from_slice(&self.settlement.to_le_bytes());
    }

    fn decode(b: &[u8]) -> Result<Entry, CellError> {
        if b[32] > 1 {
            return Err(CellError::BadField);
        }
        let mut commit = [0u8; 32];
        commit.copy_from_slice(&b[..32]);
        Ok(Entry {
            commit,
            revealed: b[32] == 1,
            status: b[33],
            fights: b[34],
            embers: u32::from_le_bytes(b[35..39].try_into().unwrap()),
            settlement: u64::from_le_bytes(b[39..47].try_into().unwrap()),
        })
    }

    pub fn committed(&self) -> bool {
        self.commit != [0u8; 32]
    }

    /// Records a replayed result.
    pub fn reveal(&mut self, r: &RunResult) {
        self.revealed = true;
        self.status = match r.status {
            Status::Cleared => 0,
            Status::Extinguished => 1,
            Status::Conceded => 2,
        };
        self.fights = r.fights_passed;
        self.embers = r.embers;
        self.settlement = r.total_settlement;
    }

    /// Ranking key: cleared, then total settlement, then Embers left.
    fn key(&self) -> (bool, u64, u32) {
        (self.status == 0, self.settlement, self.embers)
    }
}

/// Who takes the stakes: `Some(0)` side A, `Some(1)` side B, `None` each gets their own back.
pub fn winner(entries: &[Entry; 2]) -> Option<usize> {
    match (entries[0].revealed, entries[1].revealed) {
        (true, true) => match entries[0].key().cmp(&entries[1].key()) {
            core::cmp::Ordering::Greater => Some(0),
            core::cmp::Ordering::Less => Some(1),
            core::cmp::Ordering::Equal => None,
        },
        (true, false) => Some(0),
        (false, true) => Some(1),
        (false, false) => None,
    }
}

/// What a player commits to: `blake2b(player lock hash ‖ salt ‖ tape)`.
pub fn commitment(lock_hash: &[u8; 32], salt: &[u8; 32], tape: &[u8]) -> [u8; 32] {
    blake2b256(&[&lock_hash[..], &salt[..], tape])
}

impl Duel {
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(MATCH_LEN);
        out.push(if self.matched { KIND_MATCH } else { KIND_OFFER });
        out.push(self.rules_version);
        out.extend_from_slice(&self.commit_window.to_le_bytes());
        out.extend_from_slice(&self.reveal_window.to_le_bytes());
        self.sides[0].encode(&mut out);
        self.sides[1].encode(&mut out);
        if self.matched {
            out.push(self.origin_set as u8);
            out.extend_from_slice(&self.origin_block);
            out.extend_from_slice(&self.origin_out_point);
            out.extend_from_slice(&self.origin_ms.to_le_bytes());
            out.push(self.phase);
            self.entries[0].encode(&mut out);
            self.entries[1].encode(&mut out);
        }
        out
    }

    /// Parses and validates offer or match data for this rules version.
    pub fn decode(data: &[u8]) -> Result<Duel, CellError> {
        let matched = match data.first() {
            Some(&KIND_OFFER) => false,
            Some(&KIND_MATCH) => true,
            _ => return Err(CellError::WrongKind),
        };
        if data.len() != if matched { MATCH_LEN } else { OFFER_LEN } {
            return Err(CellError::WrongLength);
        }
        if data[1] != RULES_VERSION {
            return Err(CellError::WrongRulesVersion);
        }
        let u32_at = |i: usize| u32::from_le_bytes(data[i..i + 4].try_into().unwrap());
        let (commit_window, reveal_window) = (u32_at(2), u32_at(6));
        if !(MIN_WINDOW..=MAX_WINDOW).contains(&commit_window) || !(MIN_WINDOW..=MAX_WINDOW).contains(&reveal_window) {
            return Err(CellError::BadField);
        }
        let sides = [Side::decode(&data[10..63])?, Side::decode(&data[63..116])?];
        if sides[0].lock_hash == [0u8; 32] || sides[0].lock_hash == sides[1].lock_hash {
            return Err(CellError::BadField);
        }
        let mut d = Duel { matched, rules_version: data[1], commit_window, reveal_window, sides, ..Default::default() };
        if !matched {
            if !d.sides[1].loadout.is_empty() {
                return Err(CellError::BadField);
            }
            return Ok(d);
        }
        if d.sides[1].lock_hash == [0u8; 32] {
            return Err(CellError::BadField);
        }
        let m = &data[OFFER_LEN..];
        if m[0] > 1 || m[77] > 1 {
            return Err(CellError::BadField);
        }
        d.origin_set = m[0] == 1;
        d.origin_block.copy_from_slice(&m[1..33]);
        d.origin_out_point.copy_from_slice(&m[33..69]);
        d.origin_ms = u64::from_le_bytes(m[69..77].try_into().unwrap());
        d.phase = m[77];
        d.entries = [Entry::decode(&m[78..125])?, Entry::decode(&m[125..172])?];
        Ok(d)
    }

    /// The match an accepter makes of this offer.
    pub fn accepted_by(&self, lock_hash: [u8; 32], loadout: Vec<u8>) -> Duel {
        let mut m = self.clone();
        m.matched = true;
        m.sides[1].lock_hash = lock_hash;
        m.sides[1].loadout = loadout;
        m
    }

    /// End of the commit window, unix seconds (origin must be set).
    pub fn commit_deadline(&self) -> u64 {
        self.origin_ms / 1000 + self.commit_window as u64
    }

    /// End of the reveal window, unix seconds.
    pub fn reveal_deadline(&self) -> u64 {
        self.commit_deadline() + self.reveal_window as u64
    }

    /// Which side a lock hash plays, if any.
    pub fn side_of(&self, lock_hash: &[u8; 32]) -> Option<usize> {
        self.sides.iter().position(|s| &s.lock_hash == lock_hash)
    }
}
