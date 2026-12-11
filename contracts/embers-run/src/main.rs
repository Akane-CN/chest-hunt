//! Embers run type script.
//!
//! One script, two kinds of cell (layouts in `embers_core::cells`):
//!
//! - **Open**: a transaction may create run cells (kind 0) with valid data,
//!   and for every Ledger card a run cell names, the transaction must spend at
//!   least one of that card's tokens from the player's own lock (the player
//!   holds the card; the tokens go back to the player in the same transaction).
//! - **Close**: a transaction consumes one run cell and creates one result
//!   cell (kind 1). The tape is in the witness's `input_type`. The script
//!   checks that the tape belongs to this run cell (the block hash of the block
//!   that committed the run cell, taken from `header_deps`; the run cell's out
//!   point; its starting Ledger cards and rules version), replays the whole run
//!   with the same engine the browser uses, and requires the result cell's data
//!   to be exactly what the replay gives.
//! - **Burn**: result cells may be consumed with no output of this type, for
//!   example by a reward claim, so that each result is paid at most once.
//!
//! The script's args name where the tokens live (`embers_core::cells::TokenConfig`):
//! the mint lock's code hash and the xUDT script. The commission is not chosen
//! by the player: it is drawn from the run seed and written into the result.
//!
//! Anything else fails. The rules version is compiled in: a new ruleset is a
//! new binary, so the script's code hash names the rules.

#![no_std]
#![no_main]

use alloc::vec::Vec;
use ckb_std::ckb_constants::Source;
use ckb_std::ckb_types::prelude::*;
use ckb_std::error::SysError;
use ckb_std::ckb_types::packed::WitnessArgsReader;
use ckb_std::high_level::{
    load_cell_data, load_cell_lock_hash, load_cell_type_hash, load_header, load_input_out_point, load_script, load_witness,
    QueryIter,
};
use embers_core::cells::{udt_amount, TokenConfig, KIND_RESULT, KIND_RUN};
use embers_core::rng::blake2b256;
use embers_core::{replay, RunCell, Tape, TapeError};

ckb_std::entry!(program_entry);
ckb_std::default_alloc!();

/// Exit codes. 1–4 are ckb-std's syscall errors.
#[repr(i8)]
enum Error {
    Syscall = 1,
    BadShape = 5,
    BadRunCell = 6,
    NoTape = 8,
    BadTape = 9,
    WrongBlock = 10,
    WrongOutPoint = 11,
    WrongLoadout = 12,
    ResultMismatch = 14,
    BadArgs = 15,
    CardNotHeld = 16,
    WrongVersion = 20,
    WrongRuleset = 21,
    BadLoadout = 22,
    IllegalAction = 23,
    TrailingActions = 24,
    Unfinished = 25,
}

impl From<SysError> for Error {
    fn from(_: SysError) -> Self {
        Error::Syscall
    }
}

impl From<TapeError> for Error {
    fn from(e: TapeError) -> Self {
        match e {
            TapeError::WrongVersion => Error::WrongVersion,
            TapeError::WrongRuleset => Error::WrongRuleset,
            TapeError::BadLoadout(_) => Error::BadLoadout,
            TapeError::Illegal(..) => Error::IllegalAction,
            TapeError::TrailingActions => Error::TrailingActions,
            TapeError::Unfinished => Error::Unfinished,
            _ => Error::BadTape,
        }
    }
}

pub fn program_entry() -> i8 {
    match verify() {
        Ok(()) => 0,
        Err(e) => e as i8,
    }
}

fn verify() -> Result<(), Error> {
    // Code hash and args, read through a molecule reader (no cloned `Bytes`).
    let script = load_script()?;
    let script = script.as_reader();
    let mut code_hash = [0u8; 32];
    code_hash.copy_from_slice(script.code_hash().raw_data());
    let config = TokenConfig::from_run_args(script.args().raw_data()).ok_or(Error::BadArgs)?;

    let inputs: Vec<Vec<u8>> = QueryIter::new(load_cell_data, Source::GroupInput).collect();
    let outputs: Vec<Vec<u8>> = QueryIter::new(load_cell_data, Source::GroupOutput).collect();
    match (inputs.len(), outputs.len()) {
        (0, n) if n > 0 => {
            for data in &outputs {
                let run = RunCell::decode(data).map_err(|_| Error::BadRunCell)?;
                for card in &run.loadout {
                    holds(&run.player_lock_hash, &config.token_type_hash(&code_hash, *card))?;
                }
            }
            Ok(())
        }
        (1, 1) if inputs[0].first() == Some(&KIND_RUN) => close(&inputs[0], &outputs[0]),
        (n, 0) if n > 0 && inputs.iter().all(|d| d.first() == Some(&KIND_RESULT)) => Ok(()),
        _ => Err(Error::BadShape),
    }
}

fn close(run_data: &[u8], result_data: &[u8]) -> Result<(), Error> {
    let run = RunCell::decode(run_data).map_err(|_| Error::BadRunCell)?;

    // Read the tape through a molecule reader: a plain slice, never a cloned
    // `Bytes` (its reference count uses atomic instructions CKB-VM lacks).
    let witness = load_witness(0, Source::GroupInput)?;
    let witness = WitnessArgsReader::from_slice(&witness).map_err(|_| Error::NoTape)?;
    let tape_bytes = witness.input_type().to_opt().ok_or(Error::NoTape)?.raw_data();
    let tape = Tape::decode(tape_bytes)?;

    // The seed source must be this run cell: the block that committed it and its out point.
    let header = load_header(0, Source::GroupInput)?;
    if tape.block_hash != blake2b256(&[header.as_slice()]) {
        return Err(Error::WrongBlock);
    }
    let out_point = load_input_out_point(0, Source::GroupInput)?;
    let mut op = [0u8; 36];
    op.copy_from_slice(out_point.as_slice());
    if tape.out_point != op {
        return Err(Error::WrongOutPoint);
    }
    if tape.loadout != run.loadout || tape.version != run.rules_version {
        return Err(Error::WrongLoadout);
    }

    let result = replay(&tape)?;
    let expected = run.result_data(&op, &tape.seed(), &result, &blake2b256(&[tape_bytes]));
    if result_data != expected.as_slice() {
        return Err(Error::ResultMismatch);
    }
    Ok(())
}

/// The transaction spends at least one token of `token_type_hash` from `player`'s lock.
fn holds(player: &[u8; 32], token_type_hash: &[u8; 32]) -> Result<(), Error> {
    let mut i = 0;
    loop {
        match load_cell_type_hash(i, Source::Input) {
            Ok(Some(t)) if &t == token_type_hash && &load_cell_lock_hash(i, Source::Input)? == player => {
                if udt_amount(&load_cell_data(i, Source::Input)?).unwrap_or(0) > 0 {
                    return Ok(());
                }
            }
            Ok(_) => {}
            Err(SysError::IndexOutOfBound) => return Err(Error::CardNotHeld),
            Err(e) => return Err(e.into()),
        }
        i += 1;
    }
}
