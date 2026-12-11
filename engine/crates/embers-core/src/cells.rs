//! On-chain cell layouts and payouts (RULES §14). Shared by the scripts, their
//! tests and the browser, so all agree byte for byte.
//!
//! Run cell data (created when a run opens):
//!
//! | bytes | field |
//! | --- | --- |
//! | 1 | kind = 0 |
//! | 1 | rules version |
//! | 32 | player lock hash: whose Ledger cards are checked, who is paid |
//! | 1 + n | starting Ledger cards: count, then one id each |
//!
//! Result cell data (created when the run closes; the script checks every byte):
//!
//! | bytes | field |
//! | --- | --- |
//! | 1 | kind = 1 |
//! | 34 + n | the run cell's fields after the kind byte, unchanged |
//! | 36 | out point of the run cell |
//! | 1 | commission: the Ledger card drawn from the run seed (§14) |
//! | 1 | status: 0 cleared, 1 extinguished, 2 abandoned |
//! | 1 | fights passed |
//! | 4 | Embers left, u32 little-endian |
//! | 4 | Debt left, u32 little-endian |
//! | 8 | total settlement, u64 little-endian |
//! | 32 | final state hash |
//! | 32 | tape hash (BLAKE2b-256 of the whole tape) |
//!
//! Tokens: Ledger card `i` (0–5) and Ash shards (6) are xUDT tokens whose owner
//! is the mint lock for that token (see [`mint_lock_args`]).

use alloc::vec::Vec;

use crate::content::{MAX_LOADOUT, RULES_VERSION};
use crate::rng::blake2b256;
use crate::run::{RunResult, Status};

pub const KIND_RUN: u8 = 0;
pub const KIND_RESULT: u8 = 1;
/// Ledger card kinds L1–L6 are tokens 0–5.
pub const LEDGER_KINDS: u8 = 6;
/// Ash shards: the per-Night consolation, token 6.
pub const SHARD_TOKEN: u8 = 6;
pub const TOKENS: u8 = 7;

/// CKB script hash types, as serialized.
pub const HASH_TYPE_TYPE: u8 = 1;
pub const HASH_TYPE_DATA2: u8 = 4;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CellError {
    WrongKind,
    WrongLength,
    WrongRulesVersion,
    BadLoadout,
    BadField,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunCell {
    pub rules_version: u8,
    pub player_lock_hash: [u8; 32],
    pub loadout: Vec<u8>,
}

impl RunCell {
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(35 + self.loadout.len());
        out.push(KIND_RUN);
        self.encode_fields(&mut out);
        out
    }

    fn encode_fields(&self, out: &mut Vec<u8>) {
        out.push(self.rules_version);
        out.extend_from_slice(&self.player_lock_hash);
        out.push(self.loadout.len() as u8);
        out.extend_from_slice(&self.loadout);
    }

    /// Parses and validates run cell data for this rules version.
    pub fn decode(data: &[u8]) -> Result<RunCell, CellError> {
        if data.first() != Some(&KIND_RUN) {
            return Err(CellError::WrongKind);
        }
        let (cell, used) = Self::decode_fields(data, 1)?;
        if used != data.len() {
            return Err(CellError::WrongLength);
        }
        Ok(cell)
    }

    fn decode_fields(data: &[u8], at: usize) -> Result<(RunCell, usize), CellError> {
        if data.len() < at + 34 {
            return Err(CellError::WrongLength);
        }
        let n = data[at + 33] as usize;
        if data.len() < at + 34 + n {
            return Err(CellError::WrongLength);
        }
        if data[at] != RULES_VERSION {
            return Err(CellError::WrongRulesVersion);
        }
        let loadout = data[at + 34..at + 34 + n].to_vec();
        if n > MAX_LOADOUT || loadout.iter().enumerate().any(|(i, l)| *l >= LEDGER_KINDS || loadout[..i].contains(l)) {
            return Err(CellError::BadLoadout);
        }
        let mut player_lock_hash = [0u8; 32];
        player_lock_hash.copy_from_slice(&data[at + 1..at + 33]);
        Ok((RunCell { rules_version: data[at], player_lock_hash, loadout }, at + 34 + n))
    }

    /// The result cell data this run must produce, given its out point, its
    /// seed, the replayed result and the tape hash.
    pub fn result_data(&self, out_point: &[u8; 36], seed: &[u8; 32], r: &RunResult, tape_hash: &[u8; 32]) -> Vec<u8> {
        let mut out = Vec::with_capacity(35 + self.loadout.len() + 120);
        out.push(KIND_RESULT);
        self.encode_fields(&mut out);
        out.extend_from_slice(out_point);
        out.push(commission(seed));
        out.push(match r.status {
            Status::Cleared => 0,
            Status::Extinguished => 1,
            Status::Conceded => 2,
        });
        out.push(r.fights_passed);
        out.extend_from_slice(&r.embers.to_le_bytes());
        out.extend_from_slice(&r.debt.to_le_bytes());
        out.extend_from_slice(&r.total_settlement.to_le_bytes());
        out.extend_from_slice(&r.state_hash);
        out.extend_from_slice(tape_hash);
        out
    }
}

/// A result cell, as the mint lock reads it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ResultCell {
    pub run: RunCell,
    pub out_point: [u8; 36],
    pub commission: u8,
    pub status: u8,
    pub fights_passed: u8,
    pub embers: u32,
    pub debt: u32,
    pub total_settlement: u64,
    pub state_hash: [u8; 32],
    pub tape_hash: [u8; 32],
}

impl ResultCell {
    pub fn decode(data: &[u8]) -> Result<ResultCell, CellError> {
        if data.first() != Some(&KIND_RESULT) {
            return Err(CellError::WrongKind);
        }
        let (run, at) = RunCell::decode_fields(data, 1)?;
        if data.len() != at + 119 {
            return Err(CellError::WrongLength);
        }
        let d = &data[at..];
        let u32_at = |i: usize| u32::from_le_bytes([d[i], d[i + 1], d[i + 2], d[i + 3]]);
        let mut out_point = [0u8; 36];
        out_point.copy_from_slice(&d[..36]);
        let mut settlement = [0u8; 8];
        settlement.copy_from_slice(&d[47..55]);
        let mut state_hash = [0u8; 32];
        state_hash.copy_from_slice(&d[55..87]);
        let mut tape_hash = [0u8; 32];
        tape_hash.copy_from_slice(&d[87..119]);
        let (commission, status) = (d[36], d[37]);
        if commission >= LEDGER_KINDS || status > 2 {
            return Err(CellError::BadField);
        }
        Ok(ResultCell {
            run,
            out_point,
            commission,
            status,
            fights_passed: d[38],
            embers: u32_at(39),
            debt: u32_at(43),
            total_settlement: u64::from_le_bytes(settlement),
            state_hash,
            tape_hash,
        })
    }
}

/// The Ledger card a run's commission promises, drawn from its seed:
/// Common 70% (L1–L3), Rare 25% (L4–L5), Legendary 5% (L6).
/// Nobody knows it before the block that commits the run cell exists.
pub fn commission(seed: &[u8; 32]) -> u8 {
    let h = blake2b256(&[seed, b"commission"]);
    let roll = u16::from_le_bytes([h[0], h[1]]) % 100;
    match roll {
        0..=69 => h[2] % 3,
        70..=94 => 3 + h[2] % 2,
        _ => 5,
    }
}

/// What a result pays (RULES §14): `(token, amount)`, or `None`.
///
/// - Cleared with no Debt: the commission card.
/// - Cleared with Debt: one tier lower: Legendary → a Rare, Rare → a Common
///   (picked by the first byte of the final state hash), Common → 3 Ash shards.
/// - Not cleared: 1 Ash shard per Night passed (3 fights).
pub fn payout(r: &ResultCell) -> Option<(u8, u128)> {
    if r.status == 0 {
        if r.debt == 0 {
            return Some((r.commission, 1));
        }
        let pick = r.state_hash[0];
        return Some(match r.commission {
            5 => (3 + pick % 2, 1),
            3 | 4 => (pick % 3, 1),
            _ => (SHARD_TOKEN, 3),
        });
    }
    let nights = (r.fights_passed / 3) as u128;
    (nights > 0).then_some((SHARD_TOKEN, nights))
}

/// The hash of a CKB script (molecule `Script`), computed without the molecule
/// library: `code_hash`, `hash_type`, `args`.
pub fn script_hash(code_hash: &[u8; 32], hash_type: u8, args: &[u8]) -> [u8; 32] {
    let total = 16 + 32 + 1 + 4 + args.len();
    let mut b = Vec::with_capacity(total);
    b.extend_from_slice(&(total as u32).to_le_bytes());
    for offset in [16u32, 48, 49] {
        b.extend_from_slice(&offset.to_le_bytes());
    }
    b.extend_from_slice(code_hash);
    b.push(hash_type);
    b.extend_from_slice(&(args.len() as u32).to_le_bytes());
    b.extend_from_slice(args);
    blake2b256(&[&b])
}

/// Where the tokens live: the run type script's args, and the mint lock's args
/// without their first 32 bytes and last byte.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TokenConfig {
    pub mint_code_hash: [u8; 32],
    pub xudt_code_hash: [u8; 32],
    pub xudt_hash_type: u8,
}

impl TokenConfig {
    /// Run type script args: mint lock code hash, xUDT code hash, xUDT hash type.
    pub fn run_args(&self) -> Vec<u8> {
        let mut a = Vec::with_capacity(65);
        a.extend_from_slice(&self.mint_code_hash);
        a.extend_from_slice(&self.xudt_code_hash);
        a.push(self.xudt_hash_type);
        a
    }

    pub fn from_run_args(args: &[u8]) -> Option<TokenConfig> {
        if args.len() != 65 {
            return None;
        }
        let mut mint_code_hash = [0u8; 32];
        mint_code_hash.copy_from_slice(&args[..32]);
        let mut xudt_code_hash = [0u8; 32];
        xudt_code_hash.copy_from_slice(&args[32..64]);
        Some(TokenConfig { mint_code_hash, xudt_code_hash, xudt_hash_type: args[64] })
    }

    /// Mint lock args for `token`: run type code hash, xUDT code hash, xUDT hash type, token.
    pub fn mint_lock_args(&self, run_code_hash: &[u8; 32], token: u8) -> Vec<u8> {
        mint_lock_args(run_code_hash, &self.xudt_code_hash, self.xudt_hash_type, token)
    }

    /// The type hash of token `token`: xUDT whose args are the mint lock's hash.
    pub fn token_type_hash(&self, run_code_hash: &[u8; 32], token: u8) -> [u8; 32] {
        let owner = script_hash(&self.mint_code_hash, HASH_TYPE_DATA2, &self.mint_lock_args(run_code_hash, token));
        script_hash(&self.xudt_code_hash, self.xudt_hash_type, &owner)
    }
}

pub fn mint_lock_args(run_code_hash: &[u8; 32], xudt_code_hash: &[u8; 32], xudt_hash_type: u8, token: u8) -> Vec<u8> {
    let mut a = Vec::with_capacity(66);
    a.extend_from_slice(run_code_hash);
    a.extend_from_slice(xudt_code_hash);
    a.push(xudt_hash_type);
    a.push(token);
    a
}

/// The amount in xUDT cell data (u128 little-endian in the first 16 bytes).
pub fn udt_amount(data: &[u8]) -> Option<u128> {
    let b: [u8; 16] = data.get(..16)?.try_into().ok()?;
    Some(u128::from_le_bytes(b))
}
