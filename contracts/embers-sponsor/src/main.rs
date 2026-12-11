//! Embers sponsor pool lock.
//!
//! A sponsor puts testnet CKB in pool cells with this lock, so that a new player
//! who holds no CKB at all can get enough to play on chain. Nobody signs: any
//! page can spend a pool cell, but only in one of two shapes, and the pool cell
//! must be the transaction's only input (so no other script can claim the same
//! outputs, and the fee can only come out of the pool):
//!
//! **Grant** — exactly two outputs:
//! - output 0: the pool cell back (same lock, no type, no data), keeping all but
//!   the grant cell and at most `POOL_FEE_CAP` of fee;
//! - output 1: a claim cell of fiber-claim-cell's async-claim-lock (RFC 0001):
//!   it pays exactly `grant` to its receiver, who claims it with a preimage and
//!   needs no CKB for that (the claim lock takes its fee from the cell), and it
//!   can only be refunded to the sponsor, after an expiry at most `max_window`
//!   seconds after the header the transaction names in `header_deps[0]`. Its
//!   capacity is the grant plus the claim lock's fee cap.
//!
//! **Return** — exactly one output: everything back to the sponsor's lock,
//! less at most `POOL_FEE_CAP`.
//!
//! Anyone can therefore start a grant for anyone, but the CKB can only reach a
//! receiver through a claim cell, or come back to the sponsor.
//!
//! args (68 bytes): claim lock code hash (32) ‖ sponsor lock hash, first 20
//! bytes (20) ‖ grant in shannons (8, LE) ‖ max window in seconds (8, LE).

#![no_std]
#![no_main]

use ckb_std::ckb_constants::Source;
use ckb_std::ckb_types::prelude::*;
use ckb_std::error::SysError;
use ckb_std::high_level::{
    load_cell_capacity, load_cell_data, load_cell_lock, load_cell_lock_hash, load_cell_type_hash, load_header, load_input_since,
    load_script, load_script_hash,
};

ckb_std::entry!(program_entry);
ckb_std::default_alloc!();

const ARGS_LEN: usize = 68;
/// What a grant or return may leave as transaction fee: 0.01 CKB.
const POOL_FEE_CAP: u64 = 1_000_000;
/// The claim lock's own fee cap, kept in the claim cell so that its claim needs no other input.
const CLAIM_FEE_CAP: u64 = 1_000_000;
const CLAIM_ARGS_LEN: usize = 89;
const HASH_TYPE_DATA2: u8 = 4;
const SINCE_ABSOLUTE_TIMESTAMP: u64 = 0x4000_0000_0000_0000;
const SINCE_FLAGS_MASK: u64 = 0xff00_0000_0000_0000;
const SINCE_VALUE_MASK: u64 = 0x00ff_ffff_ffff_ffff;

#[repr(i8)]
enum Error {
    Syscall = 1,
    BadArgs = 40,
    NotOnlyInput = 41,
    BadShape = 42,
    PoolNotReturned = 43,
    NotAClaimCell = 44,
    WrongRefund = 45,
    WrongGrant = 46,
    ExpiryTooLate = 47,
    NoHeader = 48,
    ExtraContent = 49,
    ReturnNotToSponsor = 50,
}

impl From<SysError> for Error {
    fn from(_: SysError) -> Self {
        Error::Syscall
    }
}

pub fn program_entry() -> i8 {
    match verify() {
        Ok(()) => 0,
        Err(e) => e as i8,
    }
}

fn exists(index: usize, source: Source) -> Result<bool, Error> {
    match load_cell_capacity(index, source) {
        Ok(_) => Ok(true),
        Err(SysError::IndexOutOfBound) => Ok(false),
        Err(e) => Err(e.into()),
    }
}

fn plain(index: usize) -> Result<bool, Error> {
    Ok(load_cell_type_hash(index, Source::Output)?.is_none() && load_cell_data(index, Source::Output)?.is_empty())
}

fn le64(b: &[u8]) -> u64 {
    let mut a = [0u8; 8];
    a.copy_from_slice(&b[..8]);
    u64::from_le_bytes(a)
}

fn verify() -> Result<(), Error> {
    let script = load_script()?;
    let args = script.as_reader().args().raw_data();
    if args.len() != ARGS_LEN {
        return Err(Error::BadArgs);
    }
    let claim_code_hash = &args[..32];
    let sponsor = &args[32..52];
    let grant = le64(&args[52..60]);
    let max_window = le64(&args[60..68]);

    // The pool cell is the transaction's only input.
    match load_input_since(1, Source::Input) {
        Err(SysError::IndexOutOfBound) => {}
        Ok(_) => return Err(Error::NotOnlyInput),
        Err(e) => return Err(e.into()),
    }
    let pool_in = load_cell_capacity(0, Source::GroupInput)?;
    let own = load_script_hash()?;

    match (exists(1, Source::Output)?, exists(2, Source::Output)?) {
        // Return: one output, to the sponsor.
        (false, _) => {
            if load_cell_lock_hash(0, Source::Output)?[..20] != *sponsor {
                return Err(Error::ReturnNotToSponsor);
            }
            if !plain(0)? {
                return Err(Error::ExtraContent);
            }
            if load_cell_capacity(0, Source::Output)? < pool_in.saturating_sub(POOL_FEE_CAP) {
                return Err(Error::ReturnNotToSponsor);
            }
            Ok(())
        }
        // Grant: the pool back, then one claim cell.
        (true, false) => {
            if load_cell_lock_hash(0, Source::Output)? != own || !plain(0)? {
                return Err(Error::PoolNotReturned);
            }
            let claim_cap = load_cell_capacity(1, Source::Output)?;
            if claim_cap != grant + CLAIM_FEE_CAP {
                return Err(Error::WrongGrant);
            }
            if load_cell_capacity(0, Source::Output)? < pool_in.saturating_sub(claim_cap + POOL_FEE_CAP) {
                return Err(Error::PoolNotReturned);
            }
            if !plain(1)? {
                return Err(Error::ExtraContent);
            }
            let lock = load_cell_lock(1, Source::Output)?;
            let lock = lock.as_reader();
            let a = lock.args().raw_data();
            if lock.code_hash().raw_data() != claim_code_hash || lock.hash_type().as_slice()[0] != HASH_TYPE_DATA2 || a.len() != CLAIM_ARGS_LEN {
                return Err(Error::NotAClaimCell);
            }
            // flags (1) ‖ payment hash (32) ‖ receiver (20) ‖ refund (20) ‖ expiry (8) ‖ receiver capacity (8)
            if a[0] > 1 {
                return Err(Error::NotAClaimCell);
            }
            if &a[53..73] != sponsor {
                return Err(Error::WrongRefund);
            }
            if le64(&a[81..89]) != grant {
                return Err(Error::WrongGrant);
            }
            let expiry = le64(&a[73..81]);
            if expiry & SINCE_FLAGS_MASK != SINCE_ABSOLUTE_TIMESTAMP {
                return Err(Error::ExpiryTooLate);
            }
            let header = load_header(0, Source::HeaderDep).map_err(|_| Error::NoHeader)?;
            let now_ms = header.as_reader().raw().timestamp().unpack();
            if expiry & SINCE_VALUE_MASK > now_ms / 1000 + max_window {
                return Err(Error::ExpiryTooLate);
            }
            Ok(())
        }
        _ => Err(Error::BadShape),
    }
}
