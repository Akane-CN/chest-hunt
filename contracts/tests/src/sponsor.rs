//! The sponsor pool lock, with the real async-claim-lock binary from testnet.
use ckb_testtool::builtin::ALWAYS_SUCCESS;
use ckb_testtool::ckb_hash::blake2b_256;
use ckb_testtool::ckb_types::bytes::Bytes;
use ckb_testtool::ckb_types::core::{HeaderBuilder, HeaderView, ScriptHashType, TransactionBuilder, TransactionView};
use ckb_testtool::ckb_types::packed::{CellInput, CellOutput, OutPoint, Script, WitnessArgs};
use ckb_testtool::ckb_types::prelude::*;
use ckb_testtool::context::Context;

const MAX_CYCLES: u64 = 100_000_000;
const SPONSOR_BIN: &str = "../embers-sponsor/target/riscv64imac-unknown-none-elf/release/embers-sponsor";
const CLAIM_BIN: &str = "deps/async_claim_lock";
const CKB: u64 = 100_000_000;
const GRANT: u64 = 1_000 * CKB;
const FEE_CAP: u64 = 1_000_000;
const WINDOW: u64 = 30 * 24 * 3600;
const NOW_MS: u64 = 1_800_000_000_000;

struct Env {
    ctx: Context,
    pool_lock: Script,
    claim_op: OutPoint,
    claim_code_hash: [u8; 32],
    sponsor: Script,
    receiver: Script,
    header: HeaderView,
}

fn env() -> Env {
    let mut ctx = Context::default();
    let sponsor_bin: Bytes = std::fs::read(SPONSOR_BIN).expect("build ../embers-sponsor").into();
    let claim_bin: Bytes = std::fs::read(CLAIM_BIN).unwrap().into();
    let claim_code_hash = blake2b_256(&claim_bin);
    let sponsor_op = ctx.deploy_cell(sponsor_bin);
    let claim_op = ctx.deploy_cell(claim_bin);
    let lock_op = ctx.deploy_cell(ALWAYS_SUCCESS.clone());
    let sponsor = ctx.build_script(&lock_op, vec![9].into()).unwrap();
    let receiver = ctx.build_script(&lock_op, vec![1].into()).unwrap();
    let mut args = claim_code_hash.to_vec();
    args.extend_from_slice(&sponsor.calc_script_hash().as_slice()[..20]);
    args.extend_from_slice(&GRANT.to_le_bytes());
    args.extend_from_slice(&WINDOW.to_le_bytes());
    let pool_lock = ctx.build_script_with_hash_type(&sponsor_op, ScriptHashType::Data2, args.into()).unwrap();
    let header = HeaderBuilder::default().number(5u64).timestamp(NOW_MS).build();
    ctx.insert_header(header.clone());
    Env { ctx, pool_lock, claim_op, claim_code_hash, sponsor, receiver, header }
}

struct Grant {
    refund: [u8; 20],
    grant: u64,
    expiry_secs: u64,
    cap: u64,
    preimage: [u8; 32],
}

impl Grant {
    fn honest(e: &Env) -> Grant {
        let mut refund = [0u8; 20];
        refund.copy_from_slice(&e.sponsor.calc_script_hash().as_slice()[..20]);
        Grant { refund, grant: GRANT, expiry_secs: NOW_MS / 1000 + 7 * 24 * 3600, cap: GRANT + FEE_CAP, preimage: [42; 32] }
    }
}

fn claim_lock(e: &mut Env, g: &Grant) -> Script {
    let mut a = vec![0u8];
    a.extend_from_slice(&blake2b_256(g.preimage));
    a.extend_from_slice(&e.receiver.calc_script_hash().as_slice()[..20]);
    a.extend_from_slice(&g.refund);
    a.extend_from_slice(&(0x4000_0000_0000_0000u64 | g.expiry_secs).to_le_bytes());
    a.extend_from_slice(&g.grant.to_le_bytes());
    e.ctx.build_script_with_hash_type(&e.claim_op, ScriptHashType::Data2, a.into()).unwrap()
}

fn pool(e: &mut Env, cap: u64) -> OutPoint {
    let out = CellOutput::new_builder().capacity(cap).lock(e.pool_lock.clone()).build();
    e.ctx.create_cell(out, Bytes::new())
}

fn grant_tx(e: &mut Env, g: &Grant, keep: u64) -> TransactionView {
    let p = pool(e, 10_000 * CKB);
    let lock = claim_lock(e, g);
    TransactionBuilder::default()
        .input(CellInput::new(p, 0))
        .output(CellOutput::new_builder().capacity(keep).lock(e.pool_lock.clone()).build())
        .output_data(Bytes::new())
        .output(CellOutput::new_builder().capacity(g.cap).lock(lock).build())
        .output_data(Bytes::new())
        .header_dep(e.header.hash())
        .build()
}

fn code(r: Result<u64, ckb_testtool::ckb_error::Error>, want: i8) {
    let err = r.expect_err("expected failure").to_string();
    assert!(err.contains(&format!("error code {want} ")), "wanted {want}, got {err}");
}

const KEEP: u64 = 10_000 * CKB - GRANT - FEE_CAP - 100_000;

#[test]
fn a_grant_becomes_a_claim_cell_the_player_claims_with_no_ckb() {
    let mut e = env();
    let g = Grant::honest(&e);
    let tx = grant_tx(&mut e, &g, KEEP);
    let tx = e.ctx.complete_tx(tx);
    let cycles = e.ctx.verify_tx(&tx, MAX_CYCLES).expect("grant");
    println!("grant: {cycles} cycles");

    // The claim: the claim cell is the only input; the preimage is the witness lock; the fee comes from the cell.
    let claim = OutPoint::new(tx.hash(), 1);
    e.ctx.create_cell_with_out_point(claim.clone(), tx.outputs().get(1).unwrap(), Bytes::new());
    let witness = WitnessArgs::new_builder().lock(Some(Bytes::from(g.preimage.to_vec()))).build();
    let ctx_tx = TransactionBuilder::default()
        .input(CellInput::new(claim, 0))
        .output(CellOutput::new_builder().capacity(GRANT).lock(e.receiver.clone()).build())
        .output_data(Bytes::new())
        .witness(witness.as_bytes())
        .build();
    let ctx_tx = e.ctx.complete_tx(ctx_tx);
    let cycles = e.ctx.verify_tx(&ctx_tx, MAX_CYCLES).expect("claim");
    println!("claim: {cycles} cycles");
}

#[test]
fn grants_must_be_exactly_as_the_pool_says() {
    let mut e = env();
    let mut g = Grant::honest(&e);
    g.refund = [7; 20];
    let tx = grant_tx(&mut e, &g, KEEP);
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 45);

    let mut g = Grant::honest(&e);
    g.grant = 2 * GRANT;
    g.cap = 2 * GRANT + FEE_CAP;
    let tx = grant_tx(&mut e, &g, KEEP - GRANT);
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 46);

    let mut g = Grant::honest(&e);
    g.cap = GRANT + 2 * FEE_CAP;
    let tx = grant_tx(&mut e, &g, KEEP - FEE_CAP);
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 46);

    let mut g = Grant::honest(&e);
    g.expiry_secs = NOW_MS / 1000 + WINDOW + 1;
    let tx = grant_tx(&mut e, &g, KEEP);
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 47);

    // The pool keeps all but the grant cell and a small fee.
    let g = Grant::honest(&e);
    let tx = grant_tx(&mut e, &g, KEEP - 1_000 * CKB);
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 43);

    // No header dep, no grant.
    let g = Grant::honest(&e);
    let tx = grant_tx(&mut e, &g, KEEP).as_advanced_builder().set_header_deps(vec![]).build();
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 48);
}

#[test]
fn only_claim_cells_and_only_this_shape() {
    let mut e = env();
    let g = Grant::honest(&e);
    // A plain cell to the receiver instead of a claim cell.
    let p = pool(&mut e, 10_000 * CKB);
    let tx = TransactionBuilder::default()
        .input(CellInput::new(p, 0))
        .output(CellOutput::new_builder().capacity(KEEP).lock(e.pool_lock.clone()).build())
        .output_data(Bytes::new())
        .output(CellOutput::new_builder().capacity(g.cap).lock(e.receiver.clone()).build())
        .output_data(Bytes::new())
        .header_dep(e.header.hash())
        .build();
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 44);

    // A second input.
    let extra = e.ctx.create_cell(CellOutput::new_builder().capacity(100 * CKB).lock(e.receiver.clone()).build(), Bytes::new());
    let tx = grant_tx(&mut e, &g, KEEP).as_advanced_builder().input(CellInput::new(extra, 0)).build();
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 41);

    // A third output.
    let tx = grant_tx(&mut e, &g, KEEP - 100 * CKB)
        .as_advanced_builder()
        .output(CellOutput::new_builder().capacity(100 * CKB).lock(e.receiver.clone()).build())
        .output_data(Bytes::new().pack())
        .build();
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 42);

    // Data in the claim cell.
    let tx = grant_tx(&mut e, &g, KEEP);
    let tx = tx.as_advanced_builder().set_outputs_data(vec![Bytes::new().pack(), Bytes::from(vec![1u8]).pack()]).build();
    let tx = e.ctx.complete_tx(tx);
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 49);
    let _ = e.claim_code_hash;
}

#[test]
fn the_pool_can_only_go_back_to_the_sponsor() {
    let mut e = env();
    let p = pool(&mut e, 10_000 * CKB);
    let back = |to: &Script| {
        TransactionBuilder::default()
            .input(CellInput::new(p.clone(), 0))
            .output(CellOutput::new_builder().capacity(10_000 * CKB - 100_000).lock(to.clone()).build())
            .output_data(Bytes::new())
            .build()
    };
    let (sponsor, receiver) = (e.sponsor.clone(), e.receiver.clone());
    let tx = e.ctx.complete_tx(back(&sponsor));
    e.ctx.verify_tx(&tx, MAX_CYCLES).expect("return to sponsor");
    let tx = e.ctx.complete_tx(back(&receiver));
    code(e.ctx.verify_tx(&tx, MAX_CYCLES), 50);
}
