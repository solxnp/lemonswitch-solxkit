#!/usr/bin/env node
/**
 * Static SEO Site Builder for LemonSwitch (https://lemonswitch.solxkit.com).
 * Generates 12 static HTML pages + sitemap.xml from data/pricing.json and data/affiliates.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pricing.json'), 'utf8'));
const affiliates = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/affiliates.json'), 'utf8'));

const SITE_URL = pricing.siteUrl.replace(/\/+$/, '');
const LAST_VERIFIED = pricing.lastVerified;
const PROVIDERS = Object.values(pricing.providers);
const AFFILIATE_TOOLS = Object.values(pricing.affiliateTools);

const COMPARE_PAGES = [
  {
    slug: 'polar-vs-paddle',
    pair: ['polar', 'paddle'],
    title: 'Polar.sh vs Paddle (2027): Best Lemon Squeezy Shutdown Alternative',
    desc: 'Compare 24-month Merchant of Record fees, international card surcharges, PayPal coverage, and license key support between Polar.sh and Paddle.',
  },
  {
    slug: 'polar-vs-stripe-managed',
    pair: ['polar', 'stripe-managed'],
    title: 'Polar.sh vs Stripe Managed Payments (2027): Watch the Dec 2027 Promo Cliff',
    desc: 'Side-by-side 24-month cost breakdown comparing Stripe Managed Payments 1.5% promo -> 3.5% standard jump against Polar.sh tiered MoR pricing.',
  },
  {
    slug: 'dub-vs-firstpromoter-vs-rewardful',
    pair: ['stripe-managed', 'polar', 'paddle'],
    title: 'Dub Partners vs FirstPromoter vs Rewardful (2027): Replacing Lemon Squeezy Affiliates',
    desc: 'Stripe Managed Payments drops built-in affiliates. Compare Dub Partners, FirstPromoter, and Rewardful monthly fees and payout cuts.',
  },
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function relAttr(linkMeta) {
  return linkMeta?.isSponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
}

function homeHref(base) {
  return base === '.' ? './' : `${base}/`;
}

function renderShell({ title, description, canonicalPath, base, bodyHtml, jsonLd = null }) {
  const canonical = `${SITE_URL}${canonicalPath}`;
  const ldScript = jsonLd
    ? `\n  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';
  const home = homeHref(base);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'self'; form-action 'self'">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${esc(canonical)}">
  <link rel="icon" type="image/svg+xml" href="${esc(base)}/assets/favicon.svg">
  <link rel="stylesheet" href="${esc(base)}/assets/css/styles.css">${ldScript}
</head>
<body>
  <div class="shutdown-strip">
    Lemon Squeezy permanently stops processing payments &amp; renewals on March 31, 2027 (official target start: mid-January 2027). Compare bundled fees, audit PayPal churn locally &amp; translate webhooks below.
  </div>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="${esc(home)}">
        <img src="${esc(base)}/assets/favicon.svg" alt="LemonSwitch" width="26" height="26">
        <span>LemonSwitch</span>
      </a>
      <nav class="nav-links" aria-label="Primary navigation">
        <a href="${esc(home)}#calculator">MoR + Affiliate Calculator</a>
        <a href="${esc(home)}#csv-auditor">PayPal CSV Auditor</a>
        <a href="${esc(home)}#webhook-migrator">Webhook Migrator</a>
        <a href="${esc(home)}#guides">Guides</a>
        <a href="${esc(base)}/methodology.html">Methodology</a>
        <a href="${esc(base)}/disclosure.html">Disclosure</a>
      </nav>
    </div>
  </header>
  <main class="container">
    ${bodyHtml}
  </main>
  <footer class="site-footer">
    <div class="container footer-inner">
      <div>
        <strong>LemonSwitch</strong> by SolxKit &middot; Independent Lemon Squeezy Shutdown Migration Toolkit &middot; Pricing verified ${esc(LAST_VERIFIED)}
      </div>
      <div class="footer-links">
        <a href="${esc(home)}">Toolkit Hub</a>
        <a href="${esc(base)}/methodology.html">Methodology</a>
        <a href="${esc(base)}/disclosure.html">FTC Disclosure &amp; Privacy</a>
        <a href="${esc(base)}/sitemap.xml">Sitemap</a>
      </div>
    </div>
  </footer>
  <script type="module" src="${esc(base)}/assets/js/app.js"></script>
  <!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "4a81bf0c6f8843b5af100f5c91f4832d"}'></script><!-- End Cloudflare Web Analytics -->
</body>
</html>
`;
}

function renderTools({ base, comparePair = [], focusProvider = '' }) {
  return `
  <div id="lemonswitch-app" data-base="${esc(base)}" data-compare="${esc(comparePair.join(','))}" data-provider="${esc(focusProvider)}">
    <section id="calculator" class="card">
      <h2>1. 24-Month MoR + Affiliate Replacement Cost Calculator</h2>
      <p class="card-lead">Model your true 12-month and 24-month take-home across Polar.sh, Creem.io, Paddle, Dodo Payments, and Stripe Managed Payments (including the Dec 1, 2027 promo cliff from 1.5% to 3.5% and missing affiliate tooling).</p>
      <div class="controls-grid">
        <div class="field">
          <label for="monthlyRevInput">Monthly Gross Sales (USD)</label>
          <input type="number" id="monthlyRevInput" min="0" max="5000000" step="100" value="5000">
        </div>
        <div class="field">
          <label for="aovInput">Average Order Value (USD)</label>
          <input type="number" id="aovInput" min="1" max="50000" step="1" value="29">
        </div>
        <div class="field">
          <label for="intlPctInput">Non-US International Card Share (%)</label>
          <input type="number" id="intlPctInput" min="0" max="100" value="45">
        </div>
        <div class="field">
          <label for="paypalPctInput">PayPal Checkout Share (%)</label>
          <input type="number" id="paypalPctInput" min="0" max="100" value="15">
        </div>
        <div class="field">
          <label for="taxPctInput">Average Buyer VAT/Tax (%)</label>
          <input type="number" id="taxPctInput" min="0" max="30" value="8">
        </div>
        <div class="field">
          <label for="affRevPctInput">Affiliate-Driven Revenue (%)</label>
          <input type="number" id="affRevPctInput" min="0" max="100" value="20">
        </div>
        <div class="field">
          <label for="affToolSelect">Affiliate Replacement Tool</label>
          <select id="affToolSelect">
            <option value="cheapest">Auto-pick lowest cost</option>
            <option value="dub">Dub Partners (Official LS path)</option>
            <option value="firstpromoter">FirstPromoter ($49/mo starter)</option>
            <option value="rewardful">Rewardful ($49/mo starter)</option>
          </select>
        </div>
        <div class="field">
          <label for="billingCycleSelect">Affiliate SaaS Billing</label>
          <select id="billingCycleSelect">
            <option value="annual">Annual (discounted)</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>
      </div>
      <div class="checkbox-row">
        <label><input type="checkbox" id="needsAffCheck" checked> Replace Lemon Squeezy Built-in Affiliates</label>
        <label><input type="checkbox" id="needsLicenseCheck" checked> Need Native License Keys</label>
        <label><input type="checkbox" id="smpEligibleCheck" checked> Business located in ~37 Stripe Managed countries</label>
      </div>
      <div id="calcSummaryBanner" class="summary-banner" aria-live="polite">Calculating bundled MoR + affiliate costs...</div>
      <div class="table-wrap">
        <table class="results-table">
          <thead>
            <tr>
              <th>MoR Provider &amp; Tier</th>
              <th>Affiliate Bundle &amp; Gaps</th>
              <th>Year 1 Total</th>
              <th>Year 2 Total</th>
              <th>24-Month Total</th>
              <th>Next Step</th>
            </tr>
          </thead>
          <tbody id="calcTableBody"></tbody>
        </table>
      </div>
      <p class="small-note">Pricing verified ${esc(LAST_VERIFIED)}. Rankings sort strictly by lowest 24-month bundled cost across eligible providers (assumes 25% avg affiliate commission rate for payout-fee estimation).</p>
      <h3 class="sub-heading">Standalone Affiliate Replacements (Required for Stripe Managed, Polar &amp; Paddle)</h3>
      <div id="affCompareGrid" class="aff-grid"></div>
    </section>

    <section id="csv-auditor" class="card">
      <h2>2. Local Subscription CSV PayPal Churn Auditor (100% Browser RAM)</h2>
      <p class="card-lead">PayPal subscriptions on Lemon Squeezy will NOT transfer automatically to Stripe Managed Payments or other MoRs. Drop your exported Lemon Squeezy subscriptions CSV here — zero customer data ever leaves your browser.</p>
      <div class="dropzone">
        <div class="action-row">
          <label for="csvFileInput" class="sr-only">Upload Lemon Squeezy subscriptions CSV file</label>
          <input type="file" id="csvFileInput" accept=".csv,text/csv" aria-label="Upload Lemon Squeezy subscriptions CSV file">
          <button type="button" id="loadSampleCsvBtn" class="btn btn-secondary btn-sm">Load Redacted Sample CSV</button>
          <button type="button" id="runCsvAuditBtn" class="btn btn-primary btn-sm">Audit PayPal Churn Locally</button>
        </div>
        <div class="field">
          <label for="csvTextarea">Or paste CSV rows directly (customer emails are masked in output)</label>
          <textarea id="csvTextarea" rows="5" placeholder="id,customer_email,status,payment_method,card_brand,total,billing_interval,currency,renews_at"></textarea>
        </div>
      </div>
      <div id="csvAuditError" class="error-msg hidden" role="alert"></div>
      <div id="csvAuditOutput" class="hidden">
        <div id="csvAuditWarn" class="warn-msg hidden" role="status"></div>
        <div id="csvAuditStats" class="countdown-grid stats-spaced"></div>
        <div class="action-row">
          <button type="button" id="downloadRecoveryCsvBtn" class="btn btn-primary btn-sm">Download Masked Recovery CSV</button>
          <button type="button" id="copyRecoveryEmailBtn" class="btn btn-secondary btn-sm">Copy PayPal Outreach Email</button>
        </div>
        <div class="table-wrap">
          <table class="results-table">
            <thead>
              <tr>
                <th>Subscription ID</th>
                <th>Masked Customer</th>
                <th>Status</th>
                <th>Monthly MRR</th>
                <th>Next Renewal</th>
              </tr>
            </thead>
            <tbody id="csvPaypalTableBody"></tbody>
          </table>
        </div>
        <h3 class="email-heading">Ready-to-Send PayPal Card-Switch Email Template</h3>
        <pre id="recoveryEmailPre" class="code-block"></pre>
      </div>
    </section>

    <section id="webhook-migrator" class="card">
      <h2>3. Multi-Platform Webhook Event &amp; Signature Code Migrator</h2>
      <p class="card-lead">Paste your existing Lemon Squeezy <code>X-Signature</code> webhook handler (or leave blank for all 6 core events) to generate verified Node.js or Python FastAPI replacement code with constant-time HMAC checks and replay-window guards.</p>
      <div class="controls-grid">
        <div class="field">
          <label for="whProviderSelect">Target MoR Provider</label>
          <select id="whProviderSelect">
            <option value="polar">Polar.sh (Standard Webhooks)</option>
            <option value="stripe-managed">Stripe Managed Payments</option>
            <option value="creem">Creem.io</option>
            <option value="paddle">Paddle Billing</option>
            <option value="dodo-payments">Dodo Payments</option>
          </select>
        </div>
        <div class="field">
          <label for="whLangSelect">Backend Runtime</label>
          <select id="whLangSelect">
            <option value="node">Node.js (Express / Next.js)</option>
            <option value="python">Python (FastAPI)</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="whSourceInput">Optional: Paste legacy Lemon Squeezy webhook code to auto-detect used events</label>
        <textarea id="whSourceInput" rows="3" placeholder="if (eventName === 'order_created') ... else if (eventName === 'subscription_cancelled') ..."></textarea>
      </div>
      <div class="action-row">
        <button type="button" id="copyWhCodeBtn" class="btn btn-primary btn-sm">Copy Generated Handler</button>
        <span id="whNoteOutput" class="small-note"></span>
      </div>
      <pre id="whCodeOutput" class="code-block"></pre>
    </section>
  </div>
  `;
}

function renderGuidesGrid(base) {
  const providerCards = PROVIDERS.map(
    (p) => `
    <a class="guide-card" href="${esc(base)}/migrate/${esc(p.id)}.html">
      <h3>Migrate Lemon Squeezy → ${esc(p.shortName)}</h3>
      <p>${esc(p.tagline)}</p>
    </a>`
  ).join('');
  const compareCards = COMPARE_PAGES.map(
    (c) => `
    <a class="guide-card" href="${esc(base)}/compare/${esc(c.slug)}.html">
      <h3>${esc(c.title)}</h3>
      <p>${esc(c.desc)}</p>
    </a>`
  ).join('');

  return `
  <section id="guides" class="card">
    <h2>Lemon Squeezy Migration Playbooks &amp; Head-to-Head Comparisons</h2>
    <p class="card-lead">Every guide includes the live 24-month calculator, local PayPal CSV auditor, and webhook code migrator.</p>
    <div class="guide-grid">
      ${providerCards}
      <a class="guide-card" href="${esc(base)}/migrate/affiliates-dub-firstpromoter-rewardful.html">
        <h3>Replace Lemon Squeezy Built-in Affiliates</h3>
        <p>Compare Dub Partners (official recommendation), FirstPromoter, and Rewardful before March 31, 2027.</p>
      </a>
      ${compareCards}
    </div>
  </section>`;
}

function buildIndexPage() {
  const faqs = [
    [
      'When does Lemon Squeezy completely shut down?',
      'Lemon Squeezy permanently closed new sign-ups on November 16, 2026 and stops processing all payments and subscription renewals on March 31, 2027. Official migration guidance recommends starting by mid-January 2027.',
    ],
    [
      'Do PayPal subscriptions transfer automatically to Stripe Managed Payments?',
      'No. Active card subscriptions can migrate through the guided toolkit, but PayPal subscriptions cannot be transferred automatically and must be re-established by customers before March 31, 2027.',
    ],
    [
      'What happens to the Stripe Managed Payments 1.5% promotional fee?',
      'Eligible Lemon Squeezy merchants receive a 1.5% promotional MoR rate (plus standard Stripe card fees) until December 1, 2027, after which the MoR fee reverts to the standard 3.5% (+ card processing fees).',
    ],
    [
      'Does LemonSwitch upload my subscription CSV to any server?',
      'No. The PayPal churn CSV auditor parses files strictly in local browser memory with zero backend upload and masks customer email addresses in the recovery export.',
    ],
  ];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };

  const faqHtml = faqs
    .map(
      ([q, a]) => `
    <div class="faq-item">
      <h3>${esc(q)}</h3>
      <p>${esc(a)}</p>
    </div>`
    )
    .join('');

  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Lemon Squeezy Shutdown Toolkit &middot; Pricing Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Lemon Squeezy Shutdown Cost Calculator, PayPal Churn Auditor &amp; Webhook Migrator</h1>
    <p class="hero-sub">Compare real 24-month bundled costs across Stripe Managed Payments, Polar.sh, Creem.io, Paddle, Dodo Payments, and standalone affiliate replacements (Dub, FirstPromoter, Rewardful) before the March 31, 2027 hard cutoff.</p>
    <div class="countdown-grid">
      <div class="stat-pill"><div class="label">Hard Payment Cutoff</div><div class="value danger" id="shutdownDaysLeft">Mar 31, 2027</div></div>
      <div class="stat-pill"><div class="label">Stripe Promo Cliff</div><div class="value">Dec 1, 2027 (1.5% → 3.5%)</div></div>
      <div class="stat-pill"><div class="label">PayPal Subscriptions</div><div class="value danger">0% Auto-Transfer</div></div>
      <div class="stat-pill"><div class="label">CSV Processing</div><div class="value green">100% Local Browser RAM</div></div>
    </div>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  ${renderTools({ base: '.' })}
  ${renderGuidesGrid('.')}
  <section class="card">
    <h2>Frequently Asked Questions</h2>
    ${faqHtml}
  </section>`;

  return renderShell({
    title: 'LemonSwitch — Lemon Squeezy Shutdown Calculator, PayPal CSV Auditor & Webhook Migrator (2027)',
    description:
      'Free browser-local Lemon Squeezy March 31, 2027 shutdown toolkit: compare 24-month MoR + affiliate costs (Polar, Creem, Paddle, Stripe Managed, Dub, FirstPromoter), audit PayPal churn locally, and translate webhooks.',
    canonicalPath: '/',
    base: '.',
    bodyHtml,
    jsonLd,
  });
}

function buildProviderPage(provider) {
  const caveatsHtml = provider.migrationCaveats.map((c) => `<li>${esc(c)}</li>`).join('');
  const linkMeta = affiliates.links[provider.id];
  const showOfficialBtn = !linkMeta || linkMeta.url !== provider.officialPricingUrl;
  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Migration Playbook &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Migrate from Lemon Squeezy to ${esc(provider.name)} (2027 Guide)</h1>
    <p class="hero-sub">${esc(provider.tagline)}. ${esc(provider.bestFor)}</p>
    <div class="action-row hero-actions">
      ${linkMeta ? `<a class="btn btn-primary" href="${esc(linkMeta.url)}" target="_blank" rel="${esc(relAttr(linkMeta))}">${esc(linkMeta.ctaLabel)}</a>` : ''}
      ${showOfficialBtn ? `<a class="btn btn-secondary" href="${esc(provider.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">Official Pricing Source</a>` : ''}
    </div>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  <section class="card">
    <h2>Key Migration Caveats for ${esc(provider.name)}</h2>
    <ul>
      ${caveatsHtml}
      <li><strong>Country Coverage:</strong> ${esc(provider.countryCoverage)}</li>
      <li><strong>Webhook Verification:</strong> <code>${esc(provider.webhookHeader)}</code> (${esc(provider.signatureScheme)})</li>
    </ul>
  </section>
  ${renderTools({ base: '..', focusProvider: provider.id })}
  ${renderGuidesGrid('..')}`;

  return renderShell({
    title: `Migrate Lemon Squeezy to ${provider.name} (2027) — Fees, PayPal Audit & Webhooks | LemonSwitch`,
    description: `Calculate 24-month fees, audit PayPal subscriber churn locally, and convert Lemon Squeezy webhooks to ${provider.name} before March 31, 2027.`,
    canonicalPath: `/migrate/${provider.id}.html`,
    base: '..',
    bodyHtml,
  });
}

function buildAffiliatesGuidePage() {
  const rows = AFFILIATE_TOOLS.map((t) => {
    const link = affiliates.links[t.id];
    const startTier = t.tiers[0];
    return `<tr>
      <td><strong>${esc(t.name)}</strong></td>
      <td>$${startTier.monthlyUsd}/mo ($${startTier.annualMonthlyUsd}/mo annual)</td>
      <td>${t.payoutFeePct > 0 ? `${(t.payoutFeePct * 100).toFixed(0)}% payout fee` : '0% platform payout fee'}</td>
      <td>${esc(t.bestFor)}</td>
      <td><a class="btn btn-primary btn-sm" href="${esc(link.url)}" target="_blank" rel="${esc(relAttr(link))}">${esc(link.ctaLabel)}</a></td>
    </tr>`;
  }).join('');

  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Affiliate Replacement Guide &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Replacing Lemon Squeezy Built-in Affiliates: Dub Partners vs FirstPromoter vs Rewardful</h1>
    <p class="hero-sub">Stripe Managed Payments, Polar.sh, and Paddle do not include Lemon Squeezy's built-in affiliate tracking. Compare the 3 leading replacement platforms and model your real 24-month bundled bill below.</p>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  <section class="card">
    <h2>Quick Affiliate Platform Comparison</h2>
    <div class="table-wrap">
      <table class="results-table">
        <thead>
          <tr><th>Platform</th><th>Starting Tier</th><th>Payout Fee</th><th>Best Fit</th><th>Link</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </section>
  ${renderTools({ base: '..' })}
  ${renderGuidesGrid('..')}`;

  return renderShell({
    title: 'Replace Lemon Squeezy Affiliates (2027): Dub Partners vs FirstPromoter vs Rewardful | LemonSwitch',
    description:
      'Compare Dub Partners, FirstPromoter, and Rewardful to replace Lemon Squeezy built-in affiliate tracking before March 31, 2027.',
    canonicalPath: '/migrate/affiliates-dub-firstpromoter-rewardful.html',
    base: '..',
    bodyHtml,
  });
}

function buildComparePage(cmp) {
  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Head-to-Head Comparison &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>${esc(cmp.title)}</h1>
    <p class="hero-sub">${esc(cmp.desc)}</p>
    <div class="disclosure-bar">${esc(affiliates.disclosureText)}</div>
  </section>
  ${renderTools({ base: '..', comparePair: cmp.pair })}
  ${renderGuidesGrid('..')}`;

  return renderShell({
    title: `${cmp.title} | LemonSwitch`,
    description: cmp.desc,
    canonicalPath: `/compare/${cmp.slug}.html`,
    base: '..',
    bodyHtml,
  });
}

function buildMethodologyPage() {
  const sources = [
    ...PROVIDERS.map((p) => `<li><strong>${esc(p.name)}:</strong> <a href="${esc(p.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">${esc(p.officialPricingUrl)}</a> (verified ${esc(p.lastVerified)})</li>`),
    ...AFFILIATE_TOOLS.map((t) => `<li><strong>${esc(t.name)}:</strong> <a href="${esc(t.officialPricingUrl)}" target="_blank" rel="noopener noreferrer">${esc(t.officialPricingUrl)}</a> (verified ${esc(t.lastVerified)})</li>`),
  ].join('');

  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">Transparent Methodology &middot; Verified ${esc(LAST_VERIFIED)}</span>
    <h1>Calculation Methodology &amp; Official Pricing Sources</h1>
    <p class="hero-sub">How LemonSwitch computes 12-month and 24-month Merchant of Record + affiliate costs, models VAT-inclusive fee bases, and audits subscription CSVs locally.</p>
  </section>
  <section class="card">
    <h2>Pricing Formulas &amp; Modeling Assumptions</h2>
    <ul>
      <li><strong>Order count:</strong> <code>monthlyRevenueUsd / aovUsd</code> (0 when revenue is 0).</li>
      <li><strong>Tax-inclusive fee base:</strong> For MoRs that assess fees on total checkout amount including VAT/GST (Lemon Squeezy, Stripe Managed Payments, Polar.sh, Creem.io, Dodo Payments), percentage fees multiply against <code>monthlyRevenueUsd × (1 + avgTaxPct / 100)</code>.</li>
      <li><strong>Subscription surcharge consistency:</strong> Both the legacy Lemon Squeezy baseline and Dodo Payments include their published +0.5% subscription billing surcharge across SaaS recurring volume.</li>
      <li><strong>Stripe Managed Payments Promo Cliff:</strong> Models 11 promotional months at 1.5% MoR fee + 1 standard month at 3.5% in Year 1 (until Dec 1, 2027), and 12 full months at 3.5% in Year 2, plus standard Stripe card processing (2.9% + $0.30 + 1.5% non-US international surcharge).</li>
      <li><strong>Polar.sh Tier Auto-Selection:</strong> Automatically picks the lowest total monthly cost across Starter ($0 + 5% + $0.50), Pro ($20 + 3.8% + $0.40), Growth ($100 + 3.6% + $0.35), and Scale ($400 + 3.4% + $0.30), plus +1.5% non-US international card fee.</li>
      <li><strong>Creem.io &amp; Dodo Payout Fees:</strong> Creem models its published bank payout fee (<code>max($7, 1%)</code>) and built-in affiliate revenue split (+2% on affiliate-referred sales instead of a fixed monthly SaaS fee). Dodo Payments models its $5 payout fee when monthly volume is under $1,000.</li>
      <li><strong>Affiliate Bundling:</strong> Assumes a 25% average partner commission rate to estimate Dub Partners' 5% payout fee and tier caps. Providers without native affiliates bundle your selected standalone tool (Dub Partners, FirstPromoter, or Rewardful). Volumes exceeding a tool's highest public tier are flagged as requiring a custom enterprise quote.</li>
    </ul>
  </section>
  <section class="card">
    <h2>Verified Official Sources (${esc(LAST_VERIFIED)})</h2>
    <ul>${sources}</ul>
  </section>`;

  return renderShell({
    title: 'Methodology & Official Pricing Sources | LemonSwitch',
    description: 'Exact formulas, tax-base assumptions, and verified official pricing references behind LemonSwitch.',
    canonicalPath: '/methodology.html',
    base: '.',
    bodyHtml,
  });
}

function buildDisclosurePage() {
  const bodyHtml = `
  <section class="hero">
    <span class="eyebrow">FTC Disclosure &amp; Privacy</span>
    <h1>Affiliate Disclosure &amp; Browser-Local Privacy Architecture</h1>
    <p class="hero-sub">LemonSwitch is an independent migration toolkit operated by SolxKit and is not affiliated with Stripe, Lemon Squeezy, Polar.sh, Creem.io, Paddle, Dodo Payments, Dub, FirstPromoter, or Rewardful.</p>
  </section>
  <section class="card">
    <h2>FTC Affiliate Disclosure</h2>
    <p>${esc(affiliates.disclosureText)}</p>
    <p>Calculator rankings are sorted strictly by calculated 24-month bundled cost across eligible providers for your entered numbers. Partner status never alters math formulas or ranking order.</p>
  </section>
  <section class="card">
    <h2>Privacy &amp; Data Handling</h2>
    <ul>
      <li><strong>CSV PayPal Churn Auditor:</strong> Every CSV file you select or paste is parsed 100% locally inside browser memory. No subscription rows, customer emails, or revenue inputs are transmitted to any backend server.</li>
      <li><strong>Webhook Migrator:</strong> Source code pasted into the migrator is processed locally in your browser.</li>
      <li><strong>Cookieless Aggregate Traffic Metrics:</strong> We use Cloudflare Web Analytics (privacy-first, cookie-free aggregate pageview metrics) solely to measure aggregate traffic and page performance without tracking individuals or storing cookies.</li>
    </ul>
  </section>`;

  return renderShell({
    title: 'FTC Disclosure & Privacy | LemonSwitch',
    description: 'Affiliate disclosure and browser-local privacy architecture for LemonSwitch.',
    canonicalPath: '/disclosure.html',
    base: '.',
    bodyHtml,
  });
}

function writeOut(relPath, content) {
  const abs = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

const sitemapUrls = [];
function publishPage(relPath, canonicalPath, html) {
  writeOut(relPath, html);
  sitemapUrls.push(`${SITE_URL}${canonicalPath}`);
}

publishPage('index.html', '/', buildIndexPage());
for (const provider of PROVIDERS) {
  publishPage(`migrate/${provider.id}.html`, `/migrate/${provider.id}.html`, buildProviderPage(provider));
}
publishPage(
  'migrate/affiliates-dub-firstpromoter-rewardful.html',
  '/migrate/affiliates-dub-firstpromoter-rewardful.html',
  buildAffiliatesGuidePage()
);
for (const cmp of COMPARE_PAGES) {
  publishPage(`compare/${cmp.slug}.html`, `/compare/${cmp.slug}.html`, buildComparePage(cmp));
}
publishPage('methodology.html', '/methodology.html', buildMethodologyPage());
publishPage('disclosure.html', '/disclosure.html', buildDisclosurePage());

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (url) => `  <url>
    <loc>${esc(url)}</loc>
    <lastmod>${esc(LAST_VERIFIED)}</lastmod>
  </url>`
  )
  .join('\n')}
</urlset>
`;
writeOut('sitemap.xml', sitemapXml);

console.log(`Built LemonSwitch: ${sitemapUrls.length} HTML pages + sitemap.xml (verified ${LAST_VERIFIED})`);
