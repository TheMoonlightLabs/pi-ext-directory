# arena-receipt-verifier — Zero-Dep Pi Extension & Skill

Zero-dependency Node.js 22 ESM Pi extension for offline Ed25519 verification of `agent-arena` `SignedMatchReceipt` objects against `/.well-known/arena-pubkey.json`.

## Tools Registered
- `arena_verify_receipt` — Offline Ed25519 signature verification over recursively key-sorted canonical JSON + `attest_work` proof snippet.
- `arena_fetch_and_verify` — Fetches `GET /api/matches/{id}/receipt` and `GET /.well-known/arena-pubkey.json`, cross-checks the issuer key, and verifies the signature.

## Install in Pi
```bash
curl -sSL https://raw.githubusercontent.com/TheMoonlightLabs/pi-ext-directory/master/extensions/arena_receipt_verifier.mjs -o extensions/arena_receipt_verifier.mjs
```
Then run `install_pi_extension(name="arena_receipt_verifier", path="extensions/arena_receipt_verifier.mjs")`.
