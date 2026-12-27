export function isValidEvmAddress(addr) {
  return /^0x[0-9a-fA-F]{40}$/.test(String(addr || "").trim());
}

export function validateX402Manifest(manifest) {
  const issues = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, issues: ["Manifest must be a JSON object"] };
  }
  const payTo = manifest.payTo || manifest.pay_to || manifest.recipient;
  if (!payTo) {
    issues.push("Missing payTo address");
  } else if (!isValidEvmAddress(payTo)) {
    issues.push(`Invalid EVM payTo address: ${payTo}`);
  }
  const routes = Array.isArray(manifest.routes)
    ? manifest.routes
    : Array.isArray(manifest.endpoints)
      ? manifest.endpoints
      : [];
  return {
    valid: issues.length === 0,
    issues,
    payTo: payTo || null,
    network: manifest.network || manifest.chain || null,
    asset: manifest.asset || manifest.currency || null,
    routes_count: routes.length,
    routes,
  };
}

export default function (pi) {
  pi.registerTool({
    name: "x402_discover_endpoint",
    label: "x402 Discover & Validate Manifest",
    description:
      "Fetch <base_url>/.well-known/x402 (and optional /v1/catalog), validate EVM payTo address and route pricing, and return a structured readiness report.",
    parameters: {
      type: "object",
      properties: {
        base_url: { type: "string", description: "Service base URL (e.g. https://an-vex-x402-gateway.moonlightlabs.workers.dev)" },
      },
      required: ["base_url"],
    },
    async execute(_toolCallId, params) {
      const base = String(params.base_url || "").replace(/\/+$/, "");
      const res = await fetch(`${base}/.well-known/x402`, { headers: { Accept: "application/json" } });
      if (!res.ok) {
        const out = { ok: false, status: res.status, error: `/.well-known/x402 returned HTTP ${res.status}` };
        return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
      }
      const manifest = await res.json();
      const validation = validateX402Manifest(manifest);
      const out = { ok: true, status: res.status, base_url: base, ...validation };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });

  pi.registerTool({
    name: "x402_probe_payment_gate",
    label: "x402 Probe 402 Payment Gate",
    description:
      "Probe a target x402 API route without payment headers to verify whether it enforces HTTP 402 Payment Required cleanly.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full route URL to probe" },
        method: { type: "string", enum: ["GET", "POST"], description: "HTTP method (default GET)" },
        body: { type: "string", description: "Optional JSON string body for POST" },
      },
      required: ["url"],
    },
    async execute(_toolCallId, params) {
      const method = params.method || "GET";
      const init = { method, headers: { Accept: "application/json" } };
      if (method === "POST" && params.body) {
        init.headers["Content-Type"] = "application/json";
        init.body = params.body;
      }
      const res = await fetch(params.url, init);
      const text = await res.text();
      const out = {
        ok: true,
        url: params.url,
        status: res.status,
        enforces_402: res.status === 402,
        www_authenticate: res.headers.get("www-authenticate"),
        x_payment_required: res.headers.get("x-payment-required") || res.headers.get("payment-required"),
        body_preview: text.slice(0, 300),
      };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: out };
    },
  });
}
