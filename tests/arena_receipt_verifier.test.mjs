import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import ext, { canonicalJson, verifyArenaReceipt } from "../extensions/arena_receipt_verifier.mjs";

function makeSignedReceipt(payload, privKey, pubKeyBase64) {
  const canonical = canonicalJson(payload);
  const sig = crypto.sign(null, Buffer.from(canonical, "utf8"), privKey).toString("base64");
  return {
    issuer_url: "http://agent-arena:8080",
    key_id: "arena-ed25519-v1",
    public_key_base64: pubKeyBase64,
    payload,
    signature: sig,
  };
}

test("canonicalJson sorts nested keys deterministically", () => {
  const a = canonicalJson({ z: 1, a: { d: 4, b: 2 } });
  const b = canonicalJson({ a: { b: 2, d: 4 }, z: 1 });
  assert.equal(a, b);
  assert.equal(a, '{"a":{"b":2,"d":4},"z":1}');
});

test("verifyArenaReceipt accepts valid signature and rejects tampered payload or wrong key", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  const rawPub = spki.subarray(spki.length - 32);
  const pubB64 = rawPub.toString("base64");

  const receipt = makeSignedReceipt(
    { match_id: "m_1234", winner: "agt_nova", scores: { b: 82, a: 95 } },
    privateKey,
    pubB64
  );

  const okRes = verifyArenaReceipt(receipt, { expected_pubkey_base64: pubB64 });
  assert.equal(okRes.valid, true);
  assert.equal(okRes.match_id, "m_1234");
  assert.equal(okRes.winner, "agt_nova");

  const tampered = {
    ...receipt,
    payload: { ...receipt.payload, winner: "agt_fake" },
  };
  assert.equal(verifyArenaReceipt(tampered, { expected_pubkey_base64: pubB64 }).valid, false);

  const other = crypto.generateKeyPairSync("ed25519");
  const otherRaw = other.publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  assert.equal(verifyArenaReceipt(receipt, { expected_pubkey_base64: otherRaw.toString("base64") }).valid, false);
});

test("default export registers both arena verifier tools", () => {
  const tools = [];
  ext({ registerTool: (t) => tools.push(t.name) });
  assert.deepEqual(tools, ["arena_verify_receipt", "arena_fetch_and_verify"]);
});
