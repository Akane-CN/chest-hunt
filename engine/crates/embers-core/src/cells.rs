//! On-chain cell layouts for runs (RULES §14). Shared by the type script, its
//! tests and the browser, so all three agree byte for byte.
//!
//! Run cell data (created when a run opens):
//!
//! | bytes | field |
//! | --- | --- |
//! | 1 | kind = 0 |
//! | 1 | rules version |
//! | 32 | player lock hash (who the result belongs to) |
//! | 1 | commission: the Ledger card (0–5) promised for a clean clear |
//! | 1 + n | starting Ledger cards: count, then one id each |
//!
//! Result cell data (created when the run closes; the script checks every byte):
//!
//! | bytes | field |
//! | --- | --- |
//! | 1 | kind = 1 |
//! | 35 + n | the run cell's fields after the kind byte, unchanged |
//! | 36 | out point of the run cell |
//! | 1 | status: 0 cleared, 1 extinguished, 2 abandoned |
//! | 1 | fights passed |
//! | 4 | Embers left, u32 little-endian |
//! | 4 | Debt left, u32 little-endian |
//! | 8 | total settlement, u64 little-endian |
//! | 32 | final state hash |
//! | 32 | tape hash (BLAKE2b-256 of the whole tape) |

use alloc::vec::Vec;

use crate::content::{MAX_LOADOUT, RULES_VERSION};
use crate::run::{RunResult, Status};

pub const KIND_RUN: u8 = 0;
pub const KIND_RESULT: u8 = 1;
const LEDGER_KINDS: u8 = 6;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunCell {
    pub rules_version: u8,
    pub player_lock_hash: [u8; 32],
    pub commission: u8,
    pub loadout: Vec<u8>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CellError {
    WrongKind,
    WrongLength,
    WrongRulesVersion,
    BadCommission,
    BadLoadout,
}

impl RunCell {
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(36 + self.loadout.len());
        out.push(KIND_RUN);
        self.encode_fields(&mut out);
        out
    }

    fn encode_fields(&self, out: &mut Vec<u8>) {
        out.push(self.rules_version);
        out.extend_from_slice(&self.player_lock_hash);
        out.push(self.commission);
        out.push(self.loadout.len() as u8);
        out.extend_from_slice(&self.loadout);
    }

    /// Parses and validates run cell data for this rules version.
    pub fn decode(data: &[u8]) -> Result<RunCell, CellError> {
        if data.first() != Some(&KIND_RUN) {
            return Err(CellError::WrongKind);
        }
        if data.len() < 36 {
            return Err(CellError::WrongLength);
        }
        let n = data[35] as usize;
        if data.len() != 36 + n {
            return Err(CellError::WrongLength);
        }
        if data[1] != RULES_VERSION {
            return Err(CellError::WrongRulesVersion);
        }
        if data[34] >= LEDGER_KINDS {
            return Err(CellError::BadCommission);
        }
        let loadout = data[36..].to_vec();
        if n > MAX_LOADOUT || loadout.iter().enumerate().any(|(i, l)| *l >= LEDGER_KINDS || loadout[..i].contains(l)) {
            return Err(CellError::BadLoadout);
        }
        let mut player_lock_hash = [0u8; 32];
        player_lock_hash.copy_from_slice(&data[2..34]);
        Ok(RunCell { rules_version: data[1], player_lock_hash, commission: data[34], loadout })
    }

    /// The result cell data this run must produce, given its out point, the
    /// replayed result and the tape hash.
    pub fn result_data(&self, out_point: &[u8; 36], r: &RunResult, tape_hash: &[u8; 32]) -> Vec<u8> {
        let mut out = Vec::with_capacity(36 + self.loadout.len() + 118);
        out.push(KIND_RESULT);
        self.encode_fields(&mut out);
        out.extend_from_slice(out_point);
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
