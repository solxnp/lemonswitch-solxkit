/**
 * Lemon Squeezy Webhook Event & Signature Code Migrator.
 * Translates legacy Lemon Squeezy X-Signature handlers into Stripe Managed Payments,
 * Polar.sh, Paddle, Creem.io, or Dodo Payments (Node.js & Python FastAPI).
 */

export const LS_EVENTS = [
  'order_created',
  'subscription_created',
  'subscription_updated',
  'subscription_cancelled',
  'subscription_payment_failed',
  'license_key_created',
];

export const EVENT_MAP = {
  'stripe-managed': {
    label: 'Stripe Managed Payments',
    header: 'stripe-signature',
    events: {
      order_created: 'checkout.session.completed',
      subscription_created: 'customer.subscription.created',
      subscription_updated: 'customer.subscription.updated',
      subscription_cancelled: 'customer.subscription.deleted',
      subscription_payment_failed: 'invoice.payment_failed',
      license_key_created: null,
    },
    missingNote:
      'Stripe Managed Payments has no built-in license_key_created event. Trigger your own key generator (e.g., Keygen / database UUID) inside checkout.session.completed.',
  },
  polar: {
    label: 'Polar.sh',
    header: 'webhook-signature',
    events: {
      order_created: 'order.created',
      subscription_created: 'subscription.created',
      subscription_updated: 'subscription.updated',
      subscription_cancelled: 'subscription.canceled',
      subscription_payment_failed: 'subscription.revoked',
      license_key_created: 'benefit_grant.created',
    },
    missingNote:
      'Polar uses Standard Webhooks (webhook-id, webhook-timestamp, webhook-signature) and issues license keys via benefit_grant.created.',
  },
  paddle: {
    label: 'Paddle Billing',
    header: 'paddle-signature',
    events: {
      order_created: 'transaction.completed',
      subscription_created: 'subscription.created',
      subscription_updated: 'subscription.updated',
      subscription_cancelled: 'subscription.canceled',
      subscription_payment_failed: 'transaction.payment_failed',
      license_key_created: null,
    },
    missingNote:
      'Paddle Billing does not host native license keys. Issue keys from your own backend on transaction.completed.',
  },
  creem: {
    label: 'Creem.io',
    header: 'creem-signature',
    events: {
      order_created: 'checkout.completed',
      subscription_created: 'subscription.active',
      subscription_updated: 'subscription.update',
      subscription_cancelled: 'subscription.canceled',
      subscription_payment_failed: 'subscription.expired',
      license_key_created: 'checkout.completed',
    },
    missingNote:
      'Creem returns the generated license key directly inside the checkout.completed webhook payload (object.license.key).',
  },
  'dodo-payments': {
    label: 'Dodo Payments',
    header: 'webhook-signature',
    events: {
      order_created: 'payment.succeeded',
      subscription_created: 'subscription.active',
      subscription_updated: 'subscription.renewed',
      subscription_cancelled: 'subscription.cancelled',
      subscription_payment_failed: 'payment.failed',
      license_key_created: 'license_key.created',
    },
    missingNote:
      'Dodo Payments verifies payloads using Standard Webhooks HMAC-SHA256 headers and emits native license_key.created events.',
  },
};

export function detectEventsFromSource(sourceCode) {
  if (typeof sourceCode !== 'string' || !sourceCode.trim()) {
    return [...LS_EVENTS];
  }
  const found = LS_EVENTS.filter((ev) => sourceCode.includes(ev));
  return found.length > 0 ? found : [...LS_EVENTS];
}

function groupSupportedMappings(mappings) {
  const groups = new Map();
  const unsupported = [];
  for (const m of mappings) {
    if (!m.supported) {
      unsupported.push(m.legacy);
      continue;
    }
    if (!groups.has(m.target)) groups.set(m.target, []);
    groups.get(m.target).push(m.legacy);
  }
  return { groups, unsupported };
}

export function generateWebhookMigration({ targetProvider = 'polar', language = 'node', sourceCode = '', selectedEvents = null }) {
  const resolvedProvider = Object.prototype.hasOwnProperty.call(EVENT_MAP, targetProvider)
    ? targetProvider
    : 'polar';
  const spec = EVENT_MAP[resolvedProvider];
  const events =
    Array.isArray(selectedEvents) && selectedEvents.length > 0
      ? selectedEvents.filter((e) => LS_EVENTS.includes(e))
      : detectEventsFromSource(sourceCode);

  const mappings = events.map((lsEvent) => ({
    legacy: lsEvent,
    target: spec.events[lsEvent] || null,
    supported: Boolean(spec.events[lsEvent]),
  }));

  const missingEvents = mappings.filter((m) => !m.supported).map((m) => m.legacy);

  const code =
    language === 'python'
      ? buildPythonCode(resolvedProvider, spec, mappings)
      : buildNodeCode(resolvedProvider, spec, mappings);

  return {
    targetProvider: resolvedProvider,
    providerLabel: spec.label,
    language,
    signatureHeader: spec.header,
    mappings,
    missingEvents,
    note: spec.missingNote,
    code,
  };
}

function buildNodeCode(targetProvider, spec, mappings) {
  const { groups, unsupported } = groupSupportedMappings(mappings);
  const caseLines = [];

  for (const [targetEv, legacyList] of groups.entries()) {
    const comment = legacyList.map((l) => `"${l}"`).join(' + ');
    const calls = legacyList.map((l) => `      await handle_${l}(event);`).join('\n');
    caseLines.push(`    case '${targetEv}': // replaces Lemon Squeezy ${comment}\n${calls}\n      break;`);
  }
  for (const missing of unsupported) {
    caseLines.push(
      `    // [MANUAL ACTION] Legacy "${missing}" has no 1:1 native event on ${spec.label}. Handle inside order/checkout completion.`
    );
  }

  const verifyBlock = buildNodeVerifyBlock(targetProvider, spec.header);
  const eventTypeExpr =
    targetProvider === 'stripe-managed'
      ? 'event.type'
      : targetProvider === 'paddle'
        ? 'event.event_type'
        : targetProvider === 'creem'
          ? 'event.eventType'
          : 'event.type';

  return `// Migrated from Lemon Squeezy -> ${spec.label} (Node.js / Express raw-body handler)
// Keep your old /webhooks/lemonsqueezy route mounted until April 1, 2027 for dual-write transition.
// IMPORTANT: Mount with express.raw({ type: 'application/json' }) so req.body is the exact raw Buffer.
import crypto from 'node:crypto';

const REPLAY_TOLERANCE_SEC = 300;

${verifyBlock}

export async function handleMigratedWebhook(req, res) {
  const rawBody =
    typeof req.rawBody === 'string'
      ? req.rawBody
      : Buffer.isBuffer(req.body)
        ? req.body.toString('utf8')
        : null;
  if (!rawBody) {
    return res.status(400).json({ error: 'Raw request body Buffer required for HMAC verification' });
  }
  if (!verifySignature(req.headers, rawBody, process.env.WEBHOOK_SECRET)) {
    return res.status(401).json({ error: 'Invalid ${spec.header}' });
  }

  const event = JSON.parse(rawBody);
  const eventType = ${eventTypeExpr};

  switch (eventType) {
${caseLines.join('\n')}
    default:
      break;
  }

  return res.status(200).json({ received: true });
}
`;
}

function buildNodeVerifyBlock(targetProvider, header) {
  if (targetProvider === 'stripe-managed') {
    return `function verifySignature(headers, rawBody, secret) {
  const sigHeader = String(headers['stripe-signature'] || '');
  if (!sigHeader || !secret) return false;
  let timestamp = '';
  const signatures = [];
  for (const part of sigHeader.split(',')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === 't') timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }
  const tsNum = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsNum) || signatures.length === 0) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > REPLAY_TOLERANCE_SEC) return false;
  const expected = crypto.createHmac('sha256', secret).update(\`\${timestamp}.\${rawBody}\`).digest('hex');
  const b = Buffer.from(expected, 'utf8');
  return signatures.some((sig) => {
    const a = Buffer.from(sig, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}`;
  }
  if (targetProvider === 'paddle') {
    return `function verifySignature(headers, rawBody, secret) {
  const sigHeader = String(headers['paddle-signature'] || '');
  if (!sigHeader || !secret) return false;
  let ts = '';
  const signatures = [];
  for (const part of sigHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === 'ts') ts = v;
    if (k === 'h1' && v) signatures.push(v);
  }
  const tsNum = Number.parseInt(ts, 10);
  if (!Number.isFinite(tsNum) || signatures.length === 0) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > REPLAY_TOLERANCE_SEC) return false;
  const expected = crypto.createHmac('sha256', secret).update(\`\${ts}:\${rawBody}\`).digest('hex');
  const b = Buffer.from(expected, 'utf8');
  return signatures.some((sig) => {
    const a = Buffer.from(sig, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}`;
  }
  if (targetProvider === 'polar' || targetProvider === 'dodo-payments') {
    return `function verifySignature(headers, rawBody, secret) {
  // Standard Webhooks verification (webhook-id, webhook-timestamp, webhook-signature)
  const msgId = String(headers['webhook-id'] || '').trim();
  const ts = String(headers['webhook-timestamp'] || '').trim();
  const sig = String(headers['webhook-signature'] || '').trim();
  const tsNum = Number.parseInt(ts, 10);
  if (!msgId || !Number.isFinite(tsNum) || !sig || !secret) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > REPLAY_TOLERANCE_SEC) return false;
  const key = secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret, 'utf8');
  const expected = 'v1,' + crypto.createHmac('sha256', key).update(\`\${msgId}.\${ts}.\${rawBody}\`).digest('base64');
  const b = Buffer.from(expected, 'utf8');
  return sig.split(/\\s+/).some((c) => {
    const a = Buffer.from(c, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}`;
  }
  return `function verifySignature(headers, rawBody, secret) {
  const sig = String(headers['${header}'] || '').trim();
  if (!sig || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}`;
}

function buildPythonCode(targetProvider, spec, mappings) {
  const { groups, unsupported } = groupSupportedMappings(mappings);
  const lines = [];
  let hasIf = false;

  for (const [targetEv, legacyList] of groups.entries()) {
    const kw = hasIf ? 'elif' : 'if';
    hasIf = true;
    const comment = legacyList.map((l) => `"${l}"`).join(' + ');
    const calls = legacyList.map((l) => `        await handle_${l}(payload)`).join('\n');
    lines.push(`    ${kw} event_type == "${targetEv}":  # replaces Lemon Squeezy ${comment}\n${calls}`);
  }
  for (const missing of unsupported) {
    lines.push(`    # [MANUAL ACTION] Legacy "${missing}" has no native 1:1 event on ${spec.label}.`);
  }

  const eventKey =
    targetProvider === 'paddle'
      ? 'payload.get("event_type")'
      : targetProvider === 'creem'
        ? 'payload.get("eventType")'
        : 'payload.get("type")';

  const verifyHelper =
    targetProvider === 'stripe-managed'
      ? `def verify_signature(headers, raw_body: bytes, secret: str) -> bool:
    sig_header = headers.get("stripe-signature", "")
    if not (secret and sig_header):
        return False
    timestamp = ""
    signatures = []
    for item in sig_header.split(","):
        if "=" not in item:
            continue
        k, v = item.split("=", 1)
        k, v = k.strip(), v.strip()
        if k == "t":
            timestamp = v
        elif k == "v1" and v:
            signatures.append(v)
    try:
        ts_num = int(timestamp)
    except ValueError:
        return False
    if not signatures or abs(int(time.time()) - ts_num) > REPLAY_TOLERANCE_SEC:
        return False
    signed = f"{timestamp}.".encode("utf-8") + raw_body
    expected = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(sig, expected) for sig in signatures)`
      : targetProvider === 'paddle'
        ? `def verify_signature(headers, raw_body: bytes, secret: str) -> bool:
    sig_header = headers.get("paddle-signature", "")
    if not (secret and sig_header):
        return False
    ts = ""
    signatures = []
    for item in sig_header.split(";"):
        if "=" not in item:
            continue
        k, v = item.split("=", 1)
        k, v = k.strip(), v.strip()
        if k == "ts":
            ts = v
        elif k == "h1" and v:
            signatures.append(v)
    try:
        ts_num = int(ts)
    except ValueError:
        return False
    if not signatures or abs(int(time.time()) - ts_num) > REPLAY_TOLERANCE_SEC:
        return False
    signed = f"{ts}:".encode("utf-8") + raw_body
    expected = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(sig, expected) for sig in signatures)`
        : targetProvider === 'polar' || targetProvider === 'dodo-payments'
          ? `import base64
import binascii

def verify_signature(headers, raw_body: bytes, secret: str) -> bool:
    msg_id = headers.get("webhook-id", "").strip()
    ts = headers.get("webhook-timestamp", "").strip()
    sig = headers.get("webhook-signature", "").strip()
    if not (secret and msg_id and ts and sig):
        return False
    try:
        ts_num = int(ts)
        key = base64.b64decode(secret[6:], validate=True) if secret.startswith("whsec_") else secret.encode("utf-8")
    except (ValueError, binascii.Error):
        return False
    if abs(int(time.time()) - ts_num) > REPLAY_TOLERANCE_SEC:
        return False
    signed = f"{msg_id}.{ts}.".encode("utf-8") + raw_body
    expected = "v1," + base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode("ascii")
    return any(hmac.compare_digest(part, expected) for part in sig.split())`
          : `def verify_signature(headers, raw_body: bytes, secret: str) -> bool:
    sig = headers.get("${spec.header}", "").strip()
    if not (secret and sig):
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected)`;

  return `# Migrated from Lemon Squeezy -> ${spec.label} (Python FastAPI)
import hashlib
import hmac
import json
import os
import time
from fastapi import FastAPI, HTTPException, Request

app = FastAPI()
REPLAY_TOLERANCE_SEC = 300

${verifyHelper}

@app.post("/webhooks/${targetProvider}")
async def handle_migrated_webhook(request: Request):
    raw_body = await request.body()
    secret = os.environ.get("WEBHOOK_SECRET", "")
    if not verify_signature(request.headers, raw_body, secret):
        raise HTTPException(status_code=401, detail="Invalid ${spec.header}")

    payload = json.loads(raw_body.decode("utf-8"))
    event_type = ${eventKey}

${lines.join('\n') || '    pass'}
    return {"received": True}
`;
}
