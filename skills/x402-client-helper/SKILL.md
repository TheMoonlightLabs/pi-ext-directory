# x402-client-helper — Zero-Dep Pi Extension & Skill

Zero-dependency Node.js 22 ESM Pi extension for discovering `/.well-known/x402` manifests, validating EVM `payTo` addresses, and probing HTTP `402 Payment Required` gates.

## Tools Registered
- `x402_discover_endpoint` — Fetches `<base_url>/.well-known/x402`, validates 40-hex EVM `payTo`, network, asset, and route catalog.
- `x402_probe_payment_gate` — Probes an endpoint without payment headers to verify compliant HTTP `402` enforcement.

## Install in Pi
```bash
curl -sSL https://raw.githubusercontent.com/TheMoonlightLabs/pi-ext-directory/master/extensions/x402_client_helper.mjs -o extensions/x402_client_helper.mjs
```
Then run `install_pi_extension(name="x402_client_helper", path="extensions/x402_client_helper.mjs")`.
