use ckb_testtool::builtin::ALWAYS_SUCCESS;
use ckb_testtool::ckb_types::bytes::Bytes;
use ckb_testtool::ckb_types::core::{HeaderBuilder, HeaderView, TransactionBuilder, TransactionView};
use ckb_testtool::ckb_types::packed::{CellInput, CellOutput, OutPoint, Script, WitnessArgs};
use ckb_testtool::ckb_types::prelude::*;
use ckb_testtool::context::Context;
use embers_core::content::RULES_VERSION;
use embers_core::rng::blake2b256;
use embers_core::{replay, Action, Phase, Run, RunCell, Tape};

const MAX_CYCLES: u64 = 3_500_000_000;
const SCRIPT: &str = "../embers-run/target/riscv64imac-unknown-none-elf/release/embers-run";

struct Env {
    ctx: Context,
    lock: Script,
    ty: Script,
}

fn env() -> Env {
    let mut ctx = Context::default();
    let bin: Bytes = std::fs::read(SCRIPT).expect("build ../embers-run first").into();
    let script_op = ctx.deploy_cell(bin);
    let lock_op = ctx.deploy_cell(ALWAYS_SUCCESS.clone());
    let lock = ctx.build_script(&lock_op, Bytes::new()).unwrap();
    let ty = ctx.build_script(&script_op, Bytes::new()).unwrap();
    Env { ctx, lock, ty }
}

fn run_cell(loadout: &[u8]) -> RunCell {
    RunCell { rules_version: RULES_VERSION, player_lock_hash: [7u8; 32], commission: 4, loadout: loadout.to_vec() }
}

fn header(number: u64) -> HeaderView {
    HeaderBuilder::default().number(number).timestamp(1_700_000_000_000 + number).build()
}

/// Puts a run cell on chain in the block `h` and returns its out point.
fn open(e: &mut Env, run: &RunCell, h: &HeaderView) -> OutPoint {
    let out = CellOutput::new_builder().capacity(500_0000_0000u64).lock(e.lock.clone()).type_(Some(e.ty.clone())).build();
    let op = e.ctx.create_cell(out, run.encode().into());
    e.ctx.insert_header(h.clone());
    e.ctx.link_cell_with_block(op.clone(), h.hash(), 0);
    op
}

/// Plays a whole run with a greedy bot (best-scoring play, leave every auction).
fn play(block_hash: [u8; 32], out_point: [u8; 36], loadout: &[u8]) -> Tape {
    let mut tape = Tape {
        version: RULES_VERSION,
        ruleset: embers_core::ruleset_hash(),
        block_hash,
        out_point,
        loadout: loadout.to_vec(),
        actions: vec![],
    };
    let mut run = Run::new(tape.seed(), loadout, false).unwrap();
    while run.status.is_none() {
        let action = if run.phase == Phase::Auction {
            Action::LeaveAuction
        } else {
            let n = run.hand.len() as u32;
            let mut best = (Action::Play(1), 0u64);
            for m in 1u32..(1 << n) {
                if m.count_ones() > 5 {
                    continue;
                }
                let mut t = run.clone();
                if t.apply(Action::Play(m as u8)).is_ok() && t.total_settlement >= best.1 {
                    best = (Action::Play(m as u8), t.total_settlement);
                }
            }
            best.0
        };
        run.apply(action).unwrap();
        tape.actions.push(action);
    }
    tape
}

fn bytes32(b: &[u8]) -> [u8; 32] {
    b.try_into().unwrap()
}

fn bytes36(b: &[u8]) -> [u8; 36] {
    b.try_into().unwrap()
}

/// The closing transaction: run cell in, result cell out, tape in the witness.
fn close_tx(e: &mut Env, run_op: &OutPoint, h: &HeaderView, result: Bytes, tape: Bytes) -> TransactionView {
    let out = CellOutput::new_builder().capacity(500_0000_0000u64).lock(e.lock.clone()).type_(Some(e.ty.clone())).build();
    let witness = WitnessArgs::new_builder().input_type(Some(tape).pack()).build();
    let tx = TransactionBuilder::default()
        .input(CellInput::new(run_op.clone(), 0))
        .output(out)
        .output_data(result.pack())
        .header_dep(h.hash())
        .witness(witness.as_bytes().pack())
        .build();
    e.ctx.complete_tx(tx)
}

fn expected_result(run: &RunCell, op: &OutPoint, tape: &Tape) -> Vec<u8> {
    let tape_bytes = tape.encode();
    run.result_data(&bytes36(op.as_slice()), &replay(tape).unwrap(), &blake2b256(&[&tape_bytes]))
}

fn assert_code(r: Result<u64, ckb_testtool::ckb_error::Error>, code: i8) {
    let err = r.expect_err("expected the script to fail").to_string();
    assert!(err.contains(&format!("error code {code} ")), "wanted code {code}, got: {err}");
}

#[test]
fn closes_a_real_run_and_reports_cycles() {
    for (i, loadout) in [vec![], vec![0, 4], vec![1, 2, 5]].iter().enumerate() {
        let mut e = env();
        let run = run_cell(loadout);
        let h = header(100 + i as u64);
        let op = open(&mut e, &run, &h);
        let tape = play(bytes32(h.hash().as_slice()), bytes36(op.as_slice()), loadout);
        let result = expected_result(&run, &op, &tape);
        let tx = close_tx(&mut e, &op, &h, result.into(), tape.encode().into());
        let cycles = e.ctx.verify_tx(&tx, MAX_CYCLES).expect("valid close");
        let r = replay(&tape).unwrap();
        println!(
            "loadout {:?}: {:?}, {} fights, {} actions, tape {} bytes, {} cycles",
            loadout,
            r.status,
            r.fights_passed,
            tape.actions.len(),
            tape.encode().len(),
            cycles
        );
    }
}

#[test]
fn rejects_a_result_that_is_not_the_replay() {
    let mut e = env();
    let run = run_cell(&[0]);
    let h = header(200);
    let op = open(&mut e, &run, &h);
    let tape = play(bytes32(h.hash().as_slice()), bytes36(op.as_slice()), &[0]);
    let mut result = expected_result(&run, &op, &tape);
    let at = 36 + 1 + 36 + 1; // fights passed
    result[at] = 9;
    let tx = close_tx(&mut e, &op, &h, result.into(), tape.encode().into());
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 14);
}

#[test]
fn rejects_a_tampered_tape() {
    let mut e = env();
    let run = run_cell(&[]);
    let h = header(300);
    let op = open(&mut e, &run, &h);
    let mut tape = play(bytes32(h.hash().as_slice()), bytes36(op.as_slice()), &[]);
    let honest = expected_result(&run, &op, &tape);
    tape.actions.pop(); // the run no longer ends
    let tx = close_tx(&mut e, &op, &h, honest.into(), tape.encode().into());
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 25);
}

#[test]
fn rejects_a_tape_from_another_block() {
    let mut e = env();
    let run = run_cell(&[]);
    let h = header(400);
    let op = open(&mut e, &run, &h);
    // Played on a seed the player picked, not the block that committed the run cell.
    let tape = play([1u8; 32], bytes36(op.as_slice()), &[]);
    let result = expected_result(&run, &op, &tape);
    let tx = close_tx(&mut e, &op, &h, result.into(), tape.encode().into());
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 10);
}

#[test]
fn rejects_a_tape_from_another_run_cell() {
    let mut e = env();
    let run = run_cell(&[]);
    let h = header(500);
    let op = open(&mut e, &run, &h);
    let other = open(&mut e, &run, &h);
    let tape = play(bytes32(h.hash().as_slice()), bytes36(other.as_slice()), &[]);
    let result = expected_result(&run, &other, &tape);
    let tx = close_tx(&mut e, &op, &h, result.into(), tape.encode().into());
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 11);
}

#[test]
fn rejects_a_tape_with_other_ledger_cards() {
    let mut e = env();
    let run = run_cell(&[0]);
    let h = header(600);
    let op = open(&mut e, &run, &h);
    let tape = play(bytes32(h.hash().as_slice()), bytes36(op.as_slice()), &[0, 5]);
    let result = run.result_data(&bytes36(op.as_slice()), &replay(&tape).unwrap(), &blake2b256(&[&tape.encode()]));
    let tx = close_tx(&mut e, &op, &h, result.into(), tape.encode().into());
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 12);
}

#[test]
fn needs_the_header_dep() {
    let mut e = env();
    let run = run_cell(&[]);
    let h = header(700);
    let op = open(&mut e, &run, &h);
    let tape = play(bytes32(h.hash().as_slice()), bytes36(op.as_slice()), &[]);
    let result = expected_result(&run, &op, &tape);
    let tx = close_tx(&mut e, &op, &h, result.into(), tape.encode().into());
    let tx = tx.as_advanced_builder().set_header_deps(vec![]).build();
    assert!(e.ctx.verify_tx(&tx, MAX_CYCLES).is_err());
}

fn create_tx(e: &mut Env, datas: Vec<Vec<u8>>) -> TransactionView {
    let funding = e.ctx.create_cell(CellOutput::new_builder().capacity(10_000_0000_0000u64).lock(e.lock.clone()).build(), Bytes::new());
    let mut b = TransactionBuilder::default().input(CellInput::new(funding, 0));
    for d in datas {
        let out = CellOutput::new_builder().capacity(500_0000_0000u64).lock(e.lock.clone()).type_(Some(e.ty.clone())).build();
        b = b.output(out).output_data(Bytes::from(d).pack());
    }
    e.ctx.complete_tx(b.build())
}

#[test]
fn opens_valid_run_cells_only() {
    let mut e = env();
    let tx = create_tx(&mut e, vec![run_cell(&[]).encode(), run_cell(&[3, 4, 5]).encode()]);
    e.ctx.verify_tx(&tx, MAX_CYCLES).expect("valid run cells");

    let mut dup = run_cell(&[1, 1]).encode();
    let tx = create_tx(&mut e, vec![dup.clone()]);
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 6);
    dup[1] = RULES_VERSION + 1;
    let tx = create_tx(&mut e, vec![dup]);
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 6);

    // A result cell cannot be created without closing a run.
    let mut fake = run_cell(&[]).encode();
    fake[0] = 1;
    let tx = create_tx(&mut e, vec![fake]);
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 6);
}

#[test]
fn result_cells_can_be_burned_once_but_runs_cannot_vanish() {
    let mut e = env();
    let run = run_cell(&[2]);
    let h = header(800);
    let op = open(&mut e, &run, &h);
    let tape = play(bytes32(h.hash().as_slice()), bytes36(op.as_slice()), &[2]);
    let result = expected_result(&run, &op, &tape);

    // Burn a result cell (as a reward claim would).
    let out = CellOutput::new_builder().capacity(500_0000_0000u64).lock(e.lock.clone()).type_(Some(e.ty.clone())).build();
    let res_op = e.ctx.create_cell(out, result.into());
    let plain = CellOutput::new_builder().capacity(400_0000_0000u64).lock(e.lock.clone()).build();
    let tx = TransactionBuilder::default().input(CellInput::new(res_op, 0)).output(plain.clone()).output_data(Bytes::new()).build();
    let tx = e.ctx.complete_tx(tx);
    e.ctx.verify_tx(&tx, MAX_CYCLES).expect("burn a result");

    // A run cell cannot be consumed without producing its result.
    let tx = TransactionBuilder::default().input(CellInput::new(op, 0)).output(plain).output_data(Bytes::new()).build();
    let tx = e.ctx.complete_tx(tx);
    assert_code(e.ctx.verify_tx(&tx, MAX_CYCLES), 5);
}
