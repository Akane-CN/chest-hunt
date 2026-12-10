//! Tapes (RULES §13): header + actions, binary, and replay.

use alloc::vec::Vec;

use crate::content::RULES_VERSION;
use crate::rng::{blake2b256, run_seed};
use crate::run::{Action, Error, Run, RunResult};

/// Identifies the rule set a tape was played under; the verifier refuses others.
/// For now the hash of the rules version tag; later the hash of the content tables.
pub fn ruleset_hash() -> [u8; 32] {
    blake2b256(&[b"embers-rules", &[RULES_VERSION]])
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tape {
    pub version: u8,
    pub ruleset: [u8; 32],
    pub block_hash: [u8; 32],
    pub out_point: [u8; 36],
    pub loadout: Vec<u8>,
    pub actions: Vec<Action>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TapeError {
    Truncated,
    UnknownAction(u8),
    WrongVersion,
    WrongRuleset,
    /// The action at this index was illegal.
    Illegal(usize, Error),
    BadLoadout(Error),
    /// The tape ended while the run was still going.
    Unfinished,
    /// Actions remain after the run ended.
    TrailingActions,
}

impl Action {
    pub fn encode(&self, out: &mut Vec<u8>) {
        match *self {
            Action::Play(m) => out.extend_from_slice(&[0x01, m]),
            Action::Discard(m) => out.extend_from_slice(&[0x02, m]),
            Action::Stoke => out.push(0x03),
            Action::Rake => out.push(0x04),
            Action::ExtraHand => out.push(0x05),
            Action::UseArcana { slot, mask, param } => out.extend_from_slice(&[0x06, slot, mask, param]),
            Action::Buy(i) => out.extend_from_slice(&[0x10, i]),
            Action::Sell(i) => out.extend_from_slice(&[0x11, i]),
            Action::Reroll => out.push(0x12),
            Action::Reorder { from, to } => out.extend_from_slice(&[0x13, from, to]),
            Action::Repay(n) => out.extend_from_slice(&[0x14, n]),
            Action::LeaveAuction => out.push(0x15),
            Action::Concede => out.push(0x30),
        }
    }
}

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], TapeError> {
        let end = self.pos.checked_add(n).ok_or(TapeError::Truncated)?;
        let s = self.bytes.get(self.pos..end).ok_or(TapeError::Truncated)?;
        self.pos = end;
        Ok(s)
    }
    fn u8(&mut self) -> Result<u8, TapeError> {
        Ok(self.take(1)?[0])
    }
}

/// Decodes one action from the start of `bytes`; returns it and the bytes used.
pub fn decode_action(bytes: &[u8]) -> Result<(Action, usize), TapeError> {
    let mut r = Reader { bytes, pos: 0 };
    let op = r.u8()?;
    let a = match op {
        0x01 => Action::Play(r.u8()?),
        0x02 => Action::Discard(r.u8()?),
        0x03 => Action::Stoke,
        0x04 => Action::Rake,
        0x05 => Action::ExtraHand,
        0x06 => Action::UseArcana { slot: r.u8()?, mask: r.u8()?, param: r.u8()? },
        0x10 => Action::Buy(r.u8()?),
        0x11 => Action::Sell(r.u8()?),
        0x12 => Action::Reroll,
        0x13 => Action::Reorder { from: r.u8()?, to: r.u8()? },
        0x14 => Action::Repay(r.u8()?),
        0x15 => Action::LeaveAuction,
        0x30 => Action::Concede,
        other => return Err(TapeError::UnknownAction(other)),
    };
    Ok((a, r.pos))
}

impl Tape {
    pub fn encode(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(110 + self.actions.len() * 2);
        out.push(self.version);
        out.extend_from_slice(&self.ruleset);
        out.extend_from_slice(&self.block_hash);
        out.extend_from_slice(&self.out_point);
        out.push(self.loadout.len() as u8);
        out.extend_from_slice(&self.loadout);
        for a in &self.actions {
            a.encode(&mut out);
        }
        out
    }

    pub fn decode(bytes: &[u8]) -> Result<Tape, TapeError> {
        let mut r = Reader { bytes, pos: 0 };
        let version = r.u8()?;
        let mut ruleset = [0u8; 32];
        ruleset.copy_from_slice(r.take(32)?);
        let mut block_hash = [0u8; 32];
        block_hash.copy_from_slice(r.take(32)?);
        let mut out_point = [0u8; 36];
        out_point.copy_from_slice(r.take(36)?);
        let n = r.u8()? as usize;
        let loadout = r.take(n)?.to_vec();
        let mut actions = Vec::new();
        while r.pos < bytes.len() {
            let (a, used) = decode_action(&bytes[r.pos..])?;
            r.pos += used;
            actions.push(a);
        }
        Ok(Tape { version, ruleset, block_hash, out_point, loadout, actions })
    }

    pub fn seed(&self) -> [u8; 32] {
        run_seed(&self.block_hash, &self.out_point)
    }
}

/// Replays a whole tape. Every action must be legal and the run must end
/// exactly at the last action.
pub fn replay(tape: &Tape) -> Result<RunResult, TapeError> {
    if tape.version != RULES_VERSION {
        return Err(TapeError::WrongVersion);
    }
    if tape.ruleset != ruleset_hash() {
        return Err(TapeError::WrongRuleset);
    }
    let mut run = Run::new(tape.seed(), &tape.loadout, false).map_err(TapeError::BadLoadout)?;
    for (i, a) in tape.actions.iter().enumerate() {
        if run.status.is_some() {
            return Err(TapeError::TrailingActions);
        }
        run.apply(*a).map_err(|e| TapeError::Illegal(i, e))?;
    }
    run.result().ok_or(TapeError::Unfinished)
}
