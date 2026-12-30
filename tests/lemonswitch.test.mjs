import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { calculateBaselineCost, compareAllProviders, normalizeInputs } from '../assets/js/pricing-engine.js';
import { SAMPLE_CSV, auditSubscriptionCsv, buildRecoveryCsv, maskEmail, sanitizeCsvCell } from '../assets/js/csv-auditor.js';
import { generateWebhookMigration } from '../assets/js/webhook-migrator.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pricing.json'), 'utf8'));

test('Pricing engine models Stripe Managed Payments Dec 2027 promo cliff and LS 0.5% subscription surcharge', () => {
  const res = compareAllProviders(pricing, {
    monthlyRevenueUsd: 10000,
    aovUsd: 50,
    intlCardPct: 40,
    paypalPct: 10,
    avgTaxPct: 10,
    needsAffiliates: true,
    affiliateRevPct: 20,
    smpEligible: true,
  });
  const smp = res.estimates.find((e) => e.id === 'stripe-managed');
  assert.ok(smp, 'Stripe Managed estimate must exist');
  assert.ok(smp.year2TotalUsd > smp.year1TotalUsd, 'Year 2 must exceed Year 1 after 1.5% -> 3.5% promo ends');
  assert.ok(smp.affiliateMonthlyUsd > 0, 'Must bundle standalone affiliate software for Stripe Managed');

  // Verify baseline includes 0.5% subscription surcharge
  const baseWithSub = calculateBaselineCost(pricing, normalizeInputs({ monthlyRevenueUsd: 10000, aovUsd: 50, intlCardPct: 0, paypalPct: 0, avgTaxPct: 0 }));
  // 5% ($500) + 0.5% ($50) + 200 * $0.50 ($100) = $650
  assert.equal(baseWithSub.monthlyTotalUsd, 650);
});

test('Pricing engine handles empty strings, 0 revenue, and extreme bounds safely without NaN', () => {
  const emptyInputs = normalizeInputs({ monthlyRevenueUsd: '', aovUsd: '', intlCardPct: null });
  assert.equal(emptyInputs.monthlyRevenueUsd, 5000);
  assert.equal(emptyInputs.aovUsd, 29);
  assert.equal(emptyInputs.intlCardPct, 45);

  const zeroInputs = normalizeInputs({ monthlyRevenueUsd: 0, aovUsd: 0, intlCardPct: 999, avgTaxPct: -5 });
  assert.equal(zeroInputs.monthlyRevenueUsd, 0);
  assert.equal(zeroInputs.aovUsd, 1);

  const res = compareAllProviders(pricing, zeroInputs);
  for (const est of res.estimates) {
    assert.ok(Number.isFinite(est.year1TotalUsd));
    assert.ok(Number.isFinite(est.twoYearTotalUsd));
    assert.equal(est.year1EffectiveRatePct, 0);
  }
});

test('Ineligible Stripe Managed country pushes Stripe below eligible providers', () => {
  const res = compareAllProviders(pricing, {
    monthlyRevenueUsd: 5000,
    aovUsd: 29,
    smpEligible: false,
    needsAffiliates: false,
  });
  const smp = res.estimates.find((e) => e.id === 'stripe-managed');
  assert.equal(smp.eligible, false);
  assert.notEqual(res.winner.id, 'stripe-managed');
});

test('Polar.sh auto-selects cheaper volume tier at high revenue and affiliate cap overflow flags custom quote', () => {
  const low = compareAllProviders(pricing, { monthlyRevenueUsd: 1000, aovUsd: 25, needsAffiliates: false });
  const high = compareAllProviders(pricing, { monthlyRevenueUsd: 500000, aovUsd: 50, needsAffiliates: true, affiliateRevPct: 50, affiliateToolChoice: 'dub' });
  const polarLow = low.estimates.find((e) => e.id === 'polar');
  const polarHigh = high.estimates.find((e) => e.id === 'polar');
  assert.match(polarLow.selectedTierName, /Starter/);
  assert.doesNotMatch(polarHigh.selectedTierName, /Starter/);
  assert.equal(high.affiliateAddon.exceedsPublicCap, true);
});

test('Local CSV auditor accurately detects active PayPal churn, mrr_cents without /12 bug, and masks short emails', () => {
  const audit = auditSubscriptionCsv(SAMPLE_CSV);
  assert.equal(audit.ok, true);
  assert.equal(audit.activeCount, 7);
  assert.equal(audit.inactiveCount, 1);
  assert.equal(audit.activePaypalCount, 4);
  assert.ok(Math.abs(audit.paypalAtRiskMrr - 191.17) < 0.05);
  assert.equal(maskEmail('alex@acme-saas.io'), 'al***@acme-saas.io');
  assert.equal(maskEmail('ab@acme.io'), 'a***@acme.io');
  assert.equal(maskEmail('x@acme.io'), '*@acme.io');

  // Regression: mrr_cents must NOT be divided by 12 even when billing_interval=year
  const mrrCentsCsv = `id,customer_email,status,payment_method,mrr_cents,billing_interval,currency
sub_yr,boss@co.com,active,paypal,5000,year,USD`;
  const mrrAudit = auditSubscriptionCsv(mrrCentsCsv);
  assert.equal(mrrAudit.paypalAtRiskMrr, 50);
});

test('CSV auditor handles BOM, unquoted inner quotes, duplicate columns, mixed currencies, and formula injection', () => {
  const tricky = `\uFEFFid,customer_email,status,payment_method,note,total,Total ($),billing_interval,currency
"sub,1","=cmd|' /C calc'!A0@evil.test",active,paypal,13" laptop,"$1,200.00",,year,USD
sub_2,dev@tokyo.jp,active,paypal,normal,5000,,month,JPY`;
  const audit = auditSubscriptionCsv(tricky);
  assert.equal(audit.ok, true);
  assert.equal(audit.activePaypalCount, 2);
  assert.equal(audit.mixedCurrencies, true);
  assert.deepEqual(audit.currencies.sort(), ['JPY', 'USD']);

  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('  +1+1'), "'  +1+1");
  assert.equal(sanitizeCsvCell('\tfoo'), "'\tfoo");
  const recoveryCsv = buildRecoveryCsv(audit.paypalAtRiskRows);
  assert.doesNotMatch(recoveryCsv, /(^|,)=/);
  assert.match(recoveryCsv, /currency,monthly_mrr/);
});

test('Webhook migrator compiles valid Python even when first event is unsupported, deduplicates Creem cases, and normalizes invalid targets', () => {
  // Regression P0-2: unsupported first event + supported second event must compile cleanly in Python
  const pyEdge = generateWebhookMigration({
    targetProvider: 'stripe-managed',
    language: 'python',
    selectedEvents: ['license_key_created', 'order_created'],
  });
  assert.match(pyEdge.code, /    if event_type == "checkout\.session\.completed":/);
  assert.doesNotMatch(pyEdge.code, /^\s*elif event_type\b/m);
  execFileSync('python3', ['-c', 'import sys; compile(sys.stdin.read(), "<gen>", "exec")'], {
    input: pyEdge.code,
    encoding: 'utf8',
  });

  // Regression P0-3: Creem must merge order_created + license_key_created into one checkout.completed branch
  const creemNode = generateWebhookMigration({ targetProvider: 'creem', language: 'node' });
  const caseMatches = creemNode.code.match(/case 'checkout\.completed':/g) || [];
  assert.equal(caseMatches.length, 1);
  assert.match(creemNode.code, /handle_order_created/);
  assert.match(creemNode.code, /handle_license_key_created/);

  // Regression P1-3: invalid provider normalizes to polar cleanly
  const fallbackOut = generateWebhookMigration({ targetProvider: 'nonexistent', language: 'python' });
  assert.equal(fallbackOut.targetProvider, 'polar');
  assert.match(fallbackOut.code, /\/webhooks\/polar/);
  assert.match(fallbackOut.code, /webhook-timestamp/);

  // All 5 providers Python compile check + constant-time checks
  for (const target of ['stripe-managed', 'polar', 'paddle', 'creem', 'dodo-payments']) {
    const nodeOut = generateWebhookMigration({ targetProvider: target, language: 'node' });
    assert.match(nodeOut.code, /timingSafeEqual/);
    assert.doesNotMatch(nodeOut.code, /JSON\.stringify\(req\.body\)/);

    const pyOut = generateWebhookMigration({ targetProvider: target, language: 'python' });
    assert.match(pyOut.code, /hmac\.compare_digest/);
    execFileSync('python3', ['-c', 'import sys; compile(sys.stdin.read(), "<gen>", "exec")'], {
      input: pyOut.code,
      encoding: 'utf8',
    });
  }
});

test('Generated static HTML pages satisfy strict CSP (zero inline styles), Analytics, Canonical, rel=sponsored accuracy, and privacy rules', () => {
  const htmlFiles = [
    'index.html',
    'methodology.html',
    'disclosure.html',
    'migrate/polar.html',
    'migrate/stripe-managed.html',
    'migrate/creem.html',
    'migrate/paddle.html',
    'migrate/dodo-payments.html',
    'migrate/affiliates-dub-firstpromoter-rewardful.html',
    'compare/polar-vs-paddle.html',
    'compare/polar-vs-stripe-managed.html',
    'compare/dub-vs-firstpromoter-vs-rewardful.html',
  ];

  for (const rel of htmlFiles) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(html, /\sstyle=/i, `${rel} must not contain inline style= under strict CSP`);
    assert.doesNotMatch(html, /\sonclick=/i, `${rel} must not contain inline event handlers`);
    assert.match(html, /https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js/, `${rel} missing CF analytics beacon`);
    assert.match(html, /connect-src 'self' https:\/\/cloudflareinsights\.com/, `${rel} CSP missing cloudflareinsights connect-src`);
    assert.match(html, /<link rel="canonical" href="https:\/\/lemonswitch\.solxkit\.com\//, `${rel} missing canonical`);
    assert.doesNotMatch(html, /zero third-party analytics scripts/i, `${rel} contains contradictory privacy claim`);
  }

  // Direct links on paddle/stripe-managed must NOT carry rel="sponsored"
  const paddleHtml = fs.readFileSync(path.join(ROOT, 'migrate/paddle.html'), 'utf8');
  assert.doesNotMatch(paddleHtml, /paddle\.com\/pricing"[^>]*sponsored/);
  const smpHtml = fs.readFileSync(path.join(ROOT, 'migrate/stripe-managed.html'), 'utf8');
  assert.doesNotMatch(smpHtml, /docs\.stripe\.com\/payments\/managed-payments"[^>]*sponsored/);

  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.equal((sitemap.match(/<loc>/g) || []).length, htmlFiles.length);
});
