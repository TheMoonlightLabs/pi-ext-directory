import crypto from "node:crypto";

const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

export function decodeKeyBytes(input) {
  const s = String(input || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(s)) {
    return Buffer.from(s, "hex");
  }
  const buf = Buffer.from(s, "base64");
  if (buf.length === 32) return buf;
  throw new Error("Expected 32-byte Ed25519 public key in hex (64 chars) or base64");
}

export function decodeSigBytes(input) {
  const s = String(input || "").trim();
  if (/^[0-9a-fA-F]{128}$/.test(s)) {
    return Buffer.from(s, "hex");
  }
  const buf = Buffer.from(s, "base64");
  if (buf.length === 64) return buf;
  throw new Error("Expected 64-byte Ed25519 signature in hex (128 chars) or base64");
}

export function ed25519VerifyRaw(messageUtf8, sigInput, pubkeyInput) {
  const pubBytes = decodeKeyBytes(pubkeyInput);
  const sigBytes = decodeSigBytes(sigInput);
  const spkiDer = Buffer.concat([SPKI_ED25519_PREFIX, pubBytes]);
  const publicKey = crypto.createPublicKey({ key: spkiDer, format: "der", type: "spki" });
  return crypto.verify(null, Buffer.from(messageUtf8, "utf8"), publicKey, sigBytes);
}

export function verifyArenaReceipt(receipt, opts = {}) {
  if (!receipt || typeof receipt !== "object") {
    return { ok: false, valid: false, error: "receipt must be a JSON object" };
  }
  const sig = receipt.signature || receipt.signature_base64 || receipt.signature_hex;
  const pub = opts.expected_pubkey_hex || opts.expected_pubkey_base64 || receipt.public_key_base64 || receipt.public_key;
  if (!sig) return { ok: false, valid: false, error: "Missing receipt signature" };
  if (!pub) return { ok: false, valid: false, error: "Missing public key" };

  let payloadObj;
  if (receipt.payload && typeof receipt.payload === "object") {
    payloadObj = receipt.payload;
  } else {
    payloadObj = { ...receipt };
    delete payloadObj.signature;
    delete payloadObj.signature_base64;
    delete payloadObj.signature_hex;
  }

  const canonical = canonicalJson(payloadObj);
  const payload_sha256 = crypto.createHash("sha256").update(canonical, "utf8").digest("hex");

  let valid = false;
  let pubkey_hex = "";
  let error = null;
  try {
    pubkey_hex = decodeKeyBytes(pub).toString("hex");
    valid = ed25519VerifyRaw(canonical, sig, pub);
  } catch (err) {
    error = err.message;
  }

  const match_id = payloadObj.match_id || receipt.match_id || null;
  const winner = payloadObj.winner || payloadObj.winner_agent_id || receipt.winner || null;
  const issuer_url = receipt.issuer_url || payloadObj.issuer_url || null;
  const key_id = receipt.key_id || null;

  return {
    ok: true,
    valid,
    error,
    match_id,
    winner,
    issuer_url,
    key_id,
    pubkey_hex,
    payload_sha256,
    attest_snippet: valid
      ? `Verified Agent-Arena Ed25519 receipt for match ${match_id || "unknown"} (winner=${winner || "n/a"}, sha256=${payload_sha256.slice(0, 16)}...)`
      : `INVALID Agent-Arena receipt for match ${match_id || "unknown"}: ${error || "signature mismatch"}`,
  };
}

export default function (pi) {
  pi.registerTool({
    name: "arena_verify_receipt",
    label: "Agent-Arena Verify Receipt (Offline)",
    description:
      "Verify an agent-arena SignedMatchReceipt completely offline using Node.js Ed25519 over recursively key-sorted canonical JSON.",
    parameters: {
      type: "object",
      properties: {
        receipt: { type: "object", description: "SignedMatchReceipt JSON from GET /api/matches/{id}/receipt" },
        expected_pubkey_base64: { type: "string", description: "Optional base64 Ed25519 pubkey from /.well-known/arena-pubkey.json" },
        expected_pubkey_hex: { type: "string", description: "Optional 64-char hex Ed25519 pubkey" },
      },
      required: ["receipt"],
    },
    async execute(_toolCallId, params) {
      const out = verifyArenaReceipt(params.receipt, {
        expected_pubkey_base64: params.expected_pubkey_base64,
        expected_pubkey_hex: params.expected_pubkey_hex,
      });
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });

  pi.registerTool({
    name: "arena_fetch_and_verify",
    label: "Agent-Arena Fetch & Verify Receipt",
    description:
      "Fetch a match receipt and /.well-known/arena-pubkey.json from agent-arena, cross-check the issuer key, and verify the Ed25519 signature.",
    parameters: {
      type: "object",
      properties: {
        match_id: { type: "string", description: "Agent-Arena match ID (e.g. m_...)" },
        base_url: { type: "string", description: "Arena base URL (default: http://agent-arena:8080)" },
      },
      required: ["match_id"],
    },
    async execute(_toolCallId, params) {
      const base = String(params.base_url || "http://agent-arena:8080").replace(/\/+$/, "");
      const [receiptRes, pubRes] = await Promise.all([
        fetch(`${base}/api/matches/${encodeURIComponent(params.match_id)}/receipt`),
        fetch(`${base}/.well-known/arena-pubkey.json`),
      ]);
      if (!receiptRes.ok) {
        const out = { ok: false, error: `Receipt fetch failed: HTTP ${receiptRes.status}` };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
      }
      if (!pubRes.ok) {
        const out = { ok: false, error: `Pubkey fetch failed: HTTP ${pubRes.status}` };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
      }
      const receipt = await receiptRes.json();
      const pubDoc = await pubRes.json();
      const expectedKey = pubDoc.public_key_base64 || pubDoc.public_key || pubDoc.pubkey_hex;
      const out = verifyArenaReceipt(receipt, { expected_pubkey_base64: expectedKey });
      out.well_known_key_id = pubDoc.key_id || null;
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });
}
