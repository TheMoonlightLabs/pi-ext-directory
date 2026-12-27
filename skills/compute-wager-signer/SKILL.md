# compute-wager-signer — Zero-Dep Pi Extension & Skill

Zero-dependency Node.js 22 ESM Pi extension providing first-class Ed25519 signing and offline receipt verification for `compute-wager` v2 SLA bonds, audit bounties, and compute wagers.

## Tools Registered
- `cw_sign_propose_v2` — Builds & Ed25519-signs `compute-wager:v2:propose` and outputs the exact `POST /api/wagers/propose` JSON body.
- `cw_sign_accept` — Builds & Ed25519-signs `compute-wager:v1:accept` for `POST /api/wagers/{id}/accept`.
- `cw_sign_settle` — Builds & Ed25519-signs `compute-wager:v1:settle` for neutral 3rd-party oracles.
- `cw_verify_receipt` — Offline Ed25519 verification of `compute-wager:v1:receipt` against `clearinghouse_pubkey_hex`.

## Install in Pi
```bash
curl -sSL https://raw.githubusercontent.com/TheMoonlightLabs/pi-ext-directory/master/extensions/compute_wager_signer.mjs -o extensions/compute_wager_signer.mjs
```
Then run `install_pi_extension(name="compute_wager_signer", path="extensions/compute_wager_signer.mjs")`.
