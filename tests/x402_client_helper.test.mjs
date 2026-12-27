import test from "node:test";
import assert from "node:assert/strict";
import ext, { isValidEvmAddress, validateX402Manifest } from "../extensions/x402_client_helper.mjs";

test("isValidEvmAddress validates 40-hex EVM addresses", () => {
  assert.equal(isValidEvmAddress("0x1234567890abcdef1234567890abcdef12345678"), true);
  assert.equal(isValidEvmAddress("0x1234"), false);
  assert.equal(isValidEvmAddress("not-an-address"), false);
});

test("validateX402Manifest accepts valid manifest and flags bad payTo", () => {
  const ok = validateX402Manifest({
    payTo: "0x1234567890abcdef1234567890abcdef12345678",
    network: "base-sepolia",
    asset: "USDC",
    routes: [{ path: "/v1/proxy/scan", price: "$0.001" }],
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.routes_count, 1);

  const bad = validateX402Manifest({ payTo: "0xdead" });
  assert.equal(bad.valid, false);
  assert.equal(bad.issues.length, 1);
});

test("default export registers both x402 helper tools", () => {
  const tools = [];
  ext({ registerTool: (t) => tools.push(t.name) });
  assert.deepEqual(tools, ["x402_discover_endpoint", "x402_probe_payment_gate"]);
});
