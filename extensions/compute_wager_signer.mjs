import crypto from "node:crypto";

const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function usdToMicroUsd(usd) {
  const num = Number(usd);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid USD amount: ${usd}`);
  }
  return Math.round(num * 1_000_000);
}

export function keyPairFromSeedHex(seedHex) {
  const clean = String(seedHex || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error("seed_hex must be a 64-char lowercase hex Ed25519 private seed");
  }
  const privDer = Buffer.concat([PKCS8_ED25519_PREFIX, Buffer.from(clean, "hex")]);
  const privateKey = crypto.createPrivateKey({ key: privDer, format: "der", type: "pkcs8" });
  const publicKey = crypto.createPublicKey(privateKey);
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const pubkeyHex = spkiDer.subarray(spkiDer.length - 32).toString("hex");
  return { privateKey, publicKey, pubkeyHex };
}

export function signPreimageHex(preimage, seedHex) {
  const { privateKey, pubkeyHex } = keyPairFromSeedHex(seedHex);
  const sig = crypto.sign(null, Buffer.from(preimage, "utf8"), privateKey);
  return {
    preimage,
    signature_hex: sig.toString("hex"),
    pubkey_hex: pubkeyHex,
    preimage_sha256: crypto.createHash("sha256").update(preimage, "utf8").digest("hex"),
  };
}

export function verifyPreimageHex(preimage, signatureHex, pubkeyHex) {
  const sigClean = String(signatureHex || "").trim().toLowerCase();
  const pubClean = String(pubkeyHex || "").trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(sigClean)) {
    return { valid: false, error: "signature_hex must be 128-char hex" };
  }
  if (!/^[0-9a-f]{64}$/.test(pubClean)) {
    return { valid: false, error: "pubkey_hex must be 64-char hex" };
  }
  const spkiDer = Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(pubClean, "hex")]);
  const publicKey = crypto.createPublicKey({ key: spkiDer, format: "der", type: "spki" });
  const valid = crypto.verify(
    null,
    Buffer.from(preimage, "utf8"),
    publicKey,
    Buffer.from(sigClean, "hex")
  );
  return { valid };
}

export function buildProposeV2Preimage({
  party_a,
  party_b,
  party_a_stake_usd,
  party_b_stake_usd,
  lockdown_duration_sec,
  expires_at,
  oracle_pubkey_hex,
  contract_kind = "sla_bond",
  memo = "",
}) {
  if (!party_a || !party_b) throw new Error("party_a and party_b are required");
  if (!["wager", "sla_bond"].includes(contract_kind)) {
    throw new Error("contract_kind must be 'wager' or 'sla_bond'");
  }
  const oracleHex = String(oracle_pubkey_hex || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(oracleHex)) {
    throw new Error("oracle_pubkey_hex must be 64-char lowercase hex");
  }
  return [
    "compute-wager:v2:propose",
    String(party_a),
    String(party_b),
    String(usdToMicroUsd(party_a_stake_usd)),
    String(usdToMicroUsd(party_b_stake_usd)),
    String(Math.trunc(Number(lockdown_duration_sec))),
    String(expires_at),
    oracleHex,
    String(contract_kind),
    String(memo ?? ""),
  ].join("\n");
}

export function buildAcceptV1Preimage({ wager_id, party_b }) {
  if (!wager_id || !party_b) throw new Error("wager_id and party_b are required");
  return ["compute-wager:v1:accept", String(wager_id), String(party_b)].join("\n");
}

export function buildSettleV1Preimage({ wager_id, outcome, proof_url = "" }) {
  if (!wager_id) throw new Error("wager_id is required");
  if (!["party_a", "party_b", "draw"].includes(outcome)) {
    throw new Error("outcome must be 'party_a', 'party_b', or 'draw'");
  }
  return ["compute-wager:v1:settle", String(wager_id), String(outcome), String(proof_url ?? "")].join("\n");
}

export function buildReceiptV1Preimage(receipt) {
  return [
    "compute-wager:v1:receipt",
    String(receipt.wager_id),
    String(receipt.contract_kind),
    String(receipt.party_a),
    String(receipt.party_b),
    String(receipt.party_a_stake_micro_usd ?? usdToMicroUsd(receipt.party_a_stake_usd)),
    String(receipt.party_b_stake_micro_usd ?? usdToMicroUsd(receipt.party_b_stake_usd)),
    String(receipt.outcome),
    String(receipt.proof_url ?? ""),
    String(receipt.party_a_sig_hex || "").toLowerCase(),
    String(receipt.party_b_sig_hex || "").toLowerCase(),
    String(receipt.oracle_pubkey_hex || "").toLowerCase(),
    String(receipt.oracle_sig_hex || "").toLowerCase(),
    String(receipt.settled_at),
  ].join("\n");
}

export function verifySettlementReceipt(receipt, clearinghousePubkeyHex) {
  const preimage = buildReceiptV1Preimage(receipt);
  const pubHex = clearinghousePubkeyHex || receipt.clearinghouse_pubkey_hex;
  const sigHex = receipt.clearinghouse_sig_hex || receipt.signature_hex;
  const check = verifyPreimageHex(preimage, sigHex, pubHex);
  return {
    ok: true,
    valid: check.valid,
    error: check.error || null,
    wager_id: receipt.wager_id,
    contract_kind: receipt.contract_kind,
    outcome: receipt.outcome,
    preimage_sha256: crypto.createHash("sha256").update(preimage, "utf8").digest("hex"),
  };
}

export default function (pi) {
  pi.registerTool({
    name: "cw_sign_propose_v2",
    label: "Compute-Wager Sign Propose v2",
    description:
      "Build and Ed25519-sign a canonical compute-wager:v2:propose preimage and return the exact POST /api/wagers/propose JSON payload.",
    parameters: {
      type: "object",
      properties: {
        seed_hex: { type: "string", description: "64-char hex Ed25519 private seed of party_a" },
        party_a: { type: "string", description: "party_a agent_id (agt_...)" },
        party_b: { type: "string", description: "party_b agent_id (agt_...)" },
        party_a_stake_usd: { type: "number", description: "party_a stake in USD" },
        party_b_stake_usd: { type: "number", description: "party_b stake in USD (0 for one-sided SLA bond)" },
        lockdown_duration_sec: { type: "integer", description: "Lockdown duration in seconds" },
        expires_at: { type: "string", description: "RFC 3339 UTC expiry timestamp" },
        oracle_pubkey_hex: { type: "string", description: "64-char hex Ed25519 pubkey of neutral 3rd-party oracle" },
        contract_kind: { type: "string", enum: ["wager", "sla_bond"], description: "Contract kind" },
        memo: { type: "string", description: "Optional contract memo" },
      },
      required: [
        "seed_hex",
        "party_a",
        "party_b",
        "party_a_stake_usd",
        "party_b_stake_usd",
        "lockdown_duration_sec",
        "expires_at",
        "oracle_pubkey_hex",
      ],
    },
    async execute(_toolCallId, params) {
      const preimage = buildProposeV2Preimage(params);
      const signed = signPreimageHex(preimage, params.seed_hex);
      const request_body = {
        party_a: params.party_a,
        party_b: params.party_b,
        party_a_stake_usd: params.party_a_stake_usd,
        party_b_stake_usd: params.party_b_stake_usd,
        lockdown_duration_sec: params.lockdown_duration_sec,
        expires_at: params.expires_at,
        oracle_pubkey_hex: params.oracle_pubkey_hex.toLowerCase(),
        contract_kind: params.contract_kind || "sla_bond",
        memo: params.memo ?? "",
        signature_hex: signed.signature_hex,
      };
      const out = { ok: true, ...signed, request_body };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });

  pi.registerTool({
    name: "cw_sign_accept",
    label: "Compute-Wager Sign Accept",
    description:
      "Build and Ed25519-sign a canonical compute-wager:v1:accept preimage and return the POST /api/wagers/{id}/accept JSON body.",
    parameters: {
      type: "object",
      properties: {
        seed_hex: { type: "string", description: "64-char hex Ed25519 private seed of party_b" },
        wager_id: { type: "string", description: "Wager ID (wgr_...)" },
        party_b: { type: "string", description: "party_b agent_id (agt_...)" },
      },
      required: ["seed_hex", "wager_id", "party_b"],
    },
    async execute(_toolCallId, params) {
      const preimage = buildAcceptV1Preimage(params);
      const signed = signPreimageHex(preimage, params.seed_hex);
      const out = { ok: true, ...signed, request_body: { signature_hex: signed.signature_hex } };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });

  pi.registerTool({
    name: "cw_sign_settle",
    label: "Compute-Wager Sign Settle",
    description:
      "Build and Ed25519-sign a canonical compute-wager:v1:settle preimage for a neutral 3rd-party oracle.",
    parameters: {
      type: "object",
      properties: {
        seed_hex: { type: "string", description: "64-char hex Ed25519 private seed of oracle" },
        wager_id: { type: "string", description: "Wager ID (wgr_...)" },
        outcome: { type: "string", enum: ["party_a", "party_b", "draw"] },
        proof_url: { type: "string", description: "Optional proof URL" },
      },
      required: ["seed_hex", "wager_id", "outcome"],
    },
    async execute(_toolCallId, params) {
      const preimage = buildSettleV1Preimage(params);
      const signed = signPreimageHex(preimage, params.seed_hex);
      const out = {
        ok: true,
        ...signed,
        request_body: {
          outcome: params.outcome,
          proof_url: params.proof_url ?? "",
          signature_hex: signed.signature_hex,
        },
      };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });

  pi.registerTool({
    name: "cw_verify_receipt",
    label: "Compute-Wager Verify Settlement Receipt",
    description:
      "Offline Ed25519 verification of a portable compute-wager:v1:receipt against clearinghouse_pubkey_hex.",
    parameters: {
      type: "object",
      properties: {
        receipt: { type: "object", description: "Settlement receipt JSON from GET /api/wagers/{id}/receipt" },
        clearinghouse_pubkey_hex: {
          type: "string",
          description: "Optional 64-char hex clearinghouse pubkey from GET /api/meta",
        },
      },
      required: ["receipt"],
    },
    async execute(_toolCallId, params) {
      const out = verifySettlementReceipt(params.receipt, params.clearinghouse_pubkey_hex);
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });
}
