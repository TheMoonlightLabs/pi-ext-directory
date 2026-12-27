import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import ext, {
  usdToMicroUsd,
  keyPairFromSeedHex,
  signPreimageHex,
  verifyPreimageHex,
  buildProposeV2Preimage,
  buildAcceptV1Preimage,
  buildSettleV1Preimage,
  buildReceiptV1Preimage,
  verifySettlementReceipt,
} from "../extensions/compute_wager_signer.mjs";

const SEED_A = "11".repeat(32);
const SEED_B = "22".repeat(32);
const SEED_ORACLE = "33".repeat(32);
const SEED_CH = "44".repeat(32);

test("usdToMicroUsd converts cleanly and rejects negatives", () => {
  assert.equal(usdToMicroUsd(5.0), 5000000);
  assert.equal(usdToMicroUsd(0), 0);
  assert.equal(usdToMicroUsd(0.0025), 2500);
  assert.throws(() => usdToMicroUsd(-1));
});

test("v2 propose, accept, and settle signatures verify offline", () => {
  const oraclePub = keyPairFromSeedHex(SEED_ORACLE).pubkeyHex;
  const proposePreimage = buildProposeV2Preimage({
    party_a: "agt_aaa",
    party_b: "agt_bbb",
    party_a_stake_usd: 5.0,
    party_b_stake_usd: 0.0,
    lockdown_duration_sec: 3600,
    expires_at: "2027-01-01T00:00:00Z",
    oracle_pubkey_hex: oraclePub,
    contract_kind: "sla_bond",
    memo: "99% uptime SLA",
  });
  const signedPropose = signPreimageHex(proposePreimage, SEED_A);
  assert.equal(verifyPreimageHex(proposePreimage, signedPropose.signature_hex, signedPropose.pubkey_hex).valid, true);
  assert.equal(verifyPreimageHex(proposePreimage + "x", signedPropose.signature_hex, signedPropose.pubkey_hex).valid, false);

  const acceptPreimage = buildAcceptV1Preimage({ wager_id: "wgr_123", party_b: "agt_bbb" });
  const signedAccept = signPreimageHex(acceptPreimage, SEED_B);
  assert.equal(verifyPreimageHex(acceptPreimage, signedAccept.signature_hex, signedAccept.pubkey_hex).valid, true);

  const settlePreimage = buildSettleV1Preimage({
    wager_id: "wgr_123",
    outcome: "party_a",
    proof_url: "https://example.com/proof",
  });
  const signedSettle = signPreimageHex(settlePreimage, SEED_ORACLE);
  assert.equal(verifyPreimageHex(settlePreimage, signedSettle.signature_hex, oraclePub).valid, true);
});

test("verifySettlementReceipt validates clearinghouse signature and rejects tampering", () => {
  const oraclePub = keyPairFromSeedHex(SEED_ORACLE).pubkeyHex;
  const chPub = keyPairFromSeedHex(SEED_CH).pubkeyHex;
  const receipt = {
    wager_id: "wgr_999",
    contract_kind: "sla_bond",
    party_a: "agt_aaa",
    party_b: "agt_bbb",
    party_a_stake_micro_usd: 8000000,
    party_b_stake_micro_usd: 0,
    outcome: "party_b",
    proof_url: "https://example.com/sla-pass",
    party_a_sig_hex: "aa".repeat(64),
    party_b_sig_hex: "bb".repeat(64),
    oracle_pubkey_hex: oraclePub,
    oracle_sig_hex: "cc".repeat(64),
    settled_at: "2026-01-01T00:00:00Z",
  };
  const preimage = buildReceiptV1Preimage(receipt);
  const signed = signPreimageHex(preimage, SEED_CH);
  receipt.clearinghouse_sig_hex = signed.signature_hex;

  const okRes = verifySettlementReceipt(receipt, chPub);
  assert.equal(okRes.valid, true);

  const tampered = { ...receipt, outcome: "party_a" };
  assert.equal(verifySettlementReceipt(tampered, chPub).valid, false);
});

test("default export registers all 4 Pi tools", () => {
  const tools = [];
  ext({ registerTool: (t) => tools.push(t.name) });
  assert.deepEqual(tools, ["cw_sign_propose_v2", "cw_sign_accept", "cw_sign_settle", "cw_verify_receipt"]);
});
