/**
 * Local Lemon Squeezy Subscription CSV PayPal Churn Auditor.
 * 100% in-browser memory parsing. Zero bytes leave the user's browser.
 */

const MAX_ROWS = 50000;

export const SAMPLE_CSV = `id,customer_email,status,payment_method,card_brand,total,billing_interval,currency,renews_at
sub_1001,alex@acme-saas.io,active,paypal,,49.00,month,USD,2027-01-18
sub_1002,maria@designstudio.co,active,card,visa,29.00,month,USD,2027-01-20
sub_1003,kenji@devtools.jp,active,paypal,,290.00,year,USD,2027-04-12
sub_1004,elena@indiecraft.de,active,card,mastercard,99.00,month,USD,2027-01-25
sub_1005,lucas@microapp.fr,on_trial,paypal,,19.00,month,USD,2027-01-15
sub_1006,priya@cloudkit.in,cancelled,paypal,,49.00,month,USD,2026-12-01
sub_1007,david@growthops.uk,active,paypal,,99.00,month,USD,2027-02-02
sub_1008,sophie@metricflow.ca,active,card,amex,490.00,year,USD,2027-08-19
`;

export function parseCsv(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { headers: [], rows: [], truncated: false, unclosedQuotes: false };
  }
  const text = rawText.replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.trim() === '') {
      // RFC 4180: quotes only open a quoted field at field start
      field = '';
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) records.push(row);
      row = [];
      field = '';
      i += 1;
      if (records.length > MAX_ROWS + 1) break;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) records.push(row);
      row = [];
      field = '';
      if (records.length > MAX_ROWS + 1) break;
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) records.push(row);
  }

  if (records.length === 0) {
    return { headers: [], rows: [], truncated: false, unclosedQuotes: inQuotes };
  }

  // Deduplicate normalized header names and skip empty headers
  const seen = Object.create(null);
  const headers = records[0].map((h) => {
    const norm = h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!norm) return '';
    if (!seen[norm]) {
      seen[norm] = 1;
      return norm;
    }
    seen[norm] += 1;
    return `${norm}_${seen[norm]}`;
  });

  const truncated = records.length - 1 > MAX_ROWS;
  const dataRecords = records.slice(1, MAX_ROWS + 1);
  const rows = dataRecords.map((cells) => {
    const obj = Object.create(null);
    for (let i = 0; i < headers.length; i += 1) {
      const key = headers[i];
      if (!key) continue;
      obj[key] = cells[i] ?? '';
    }
    return obj;
  });

  return { headers: headers.filter(Boolean), rows, truncated, unclosedQuotes: inQuotes };
}

function pickFieldWithKey(obj, candidates) {
  for (const key of candidates) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== '') {
      return { key, value: obj[key] };
    }
  }
  return { key: '', value: '' };
}

function pickField(obj, candidates) {
  return pickFieldWithKey(obj, candidates).value;
}

function parseAmount(rawVal, isCentsColumn) {
  if (!rawVal) return 0;
  const cleaned = String(rawVal).replace(/[^0-9.-]/g, '');
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return isCentsColumn ? parsed / 100 : parsed;
}

function toMonthlyMrr(amount, intervalRaw) {
  const interval = String(intervalRaw || 'month').toLowerCase();
  if (interval.includes('year') || interval.includes('annual')) return amount / 12;
  if (interval.includes('quarter')) return amount / 3;
  if (interval.includes('week')) return amount * 4.3333;
  if (interval.includes('day')) return amount * 30;
  return amount;
}

export function maskEmail(email) {
  const str = String(email || '').trim();
  const atIdx = str.indexOf('@');
  if (atIdx <= 0) return 'redacted-customer';
  const local = str.slice(0, atIdx);
  const domain = str.slice(atIdx + 1);
  if (local.length <= 1) return `*@${domain}`;
  if (local.length === 2) return `${local[0]}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export function sanitizeCsvCell(val) {
  const str = String(val ?? '');
  const trimmedStart = str.replace(/^[\s\u0000-\u001F]+/, '');
  const needsPrefix = /^[=+\-@\t\r]/.test(str) || /^[=+\-@]/.test(trimmedStart);
  const neutralized = needsPrefix ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function auditSubscriptionCsv(rawText) {
  const { headers, rows, truncated, unclosedQuotes } = parseCsv(rawText);
  if (rows.length === 0) {
    return {
      ok: false,
      error: 'No subscription rows detected. Paste or upload a CSV with status, payment_method/card_brand, and total/price columns.',
    };
  }

  const activeStatuses = new Set(['active', 'on_trial', 'past_due', 'paused', 'trialing']);
  let totalRows = 0;
  let activeCount = 0;
  let inactiveCount = 0;
  let activeCardCount = 0;
  let activePaypalCount = 0;
  let activeUnknownCount = 0;
  let activeTotalMrr = 0;
  let paypalAtRiskMrr = 0;
  const paypalAtRiskRows = [];
  const currencyTotals = Object.create(null);
  const allCurrencies = new Set();

  for (const row of rows) {
    totalRows += 1;
    const status = String(pickField(row, ['status', 'subscription_status', 'state']) || 'active')
      .toLowerCase()
      .trim();
    const isActive = activeStatuses.has(status);
    if (!isActive) {
      inactiveCount += 1;
      continue;
    }

    activeCount += 1;
    const paymentRaw = [
      pickField(row, ['payment_method', 'gateway', 'payment_processor', 'billing_method', 'source']),
      pickField(row, ['card_brand', 'brand']),
    ]
      .join(' ')
      .toLowerCase();

    const currency = String(pickField(row, ['currency', 'currency_code']) || 'USD')
      .trim()
      .toUpperCase() || 'USD';
    allCurrencies.add(currency);

    // Explicitly separate already-normalized MRR columns from interval-billed totals
    const mrrCentsHit = pickFieldWithKey(row, ['mrr_cents']);
    const mrrHit = pickFieldWithKey(row, ['mrr']);
    const totalCentsHit = pickFieldWithKey(row, ['total_cents', 'price_cents', 'subtotal_cents']);
    const totalHit = pickFieldWithKey(row, ['total', 'price', 'amount', 'unit_price', 'subtotal', 'recurring_total']);
    const interval = pickField(row, ['billing_interval', 'interval', 'billing_cycle', 'period', 'frequency']);

    let mrr = 0;
    if (mrrCentsHit.key) {
      mrr = parseAmount(mrrCentsHit.value, true);
    } else if (mrrHit.key) {
      mrr = parseAmount(mrrHit.value, false);
    } else if (totalCentsHit.key) {
      mrr = toMonthlyMrr(parseAmount(totalCentsHit.value, true), interval);
    } else if (totalHit.key) {
      mrr = toMonthlyMrr(parseAmount(totalHit.value, false), interval);
    }

    activeTotalMrr += mrr;

    if (paymentRaw.includes('paypal')) {
      activePaypalCount += 1;
      paypalAtRiskMrr += mrr;
      currencyTotals[currency] = (currencyTotals[currency] || 0) + mrr;
      paypalAtRiskRows.push({
        id: pickField(row, ['id', 'subscription_id', 'identifier']) || `row_${totalRows}`,
        maskedEmail: maskEmail(pickField(row, ['customer_email', 'user_email', 'email'])),
        status,
        currency,
        mrrUsd: round2(mrr),
        arrUsd: round2(mrr * 12),
        renewsAt: pickField(row, ['renews_at', 'next_billing_date', 'ends_at']) || 'Before 2027-03-31',
      });
    } else if (
      /visa|mastercard|amex|discover|card|stripe|apple_pay|google_pay|jcb|diners/.test(paymentRaw)
    ) {
      activeCardCount += 1;
    } else {
      activeUnknownCount += 1;
    }
  }

  paypalAtRiskRows.sort((a, b) => b.mrrUsd - a.mrrUsd);

  const currencies = Array.from(allCurrencies);
  const mixedCurrencies = currencies.length > 1;
  const primaryCurrency = currencies.length === 1 ? currencies[0] : 'MIXED';
  const currencyBreakdown = Object.entries(currencyTotals).map(([code, mrr]) => ({
    currency: code,
    mrr: round2(mrr),
    arr: round2(mrr * 12),
  }));

  const paypalShareOfMrrPct = activeTotalMrr > 0 ? round2((paypalAtRiskMrr / activeTotalMrr) * 100) : 0;

  return {
    ok: true,
    truncated,
    unclosedQuotes,
    detectedColumns: headers.length,
    totalRows,
    activeCount,
    inactiveCount,
    activeCardCount,
    activePaypalCount,
    activeUnknownCount,
    activeTotalMrr: round2(activeTotalMrr),
    paypalAtRiskMrr: round2(paypalAtRiskMrr),
    paypalAtRiskArr: round2(paypalAtRiskMrr * 12),
    paypalShareOfMrrPct,
    currencies,
    mixedCurrencies,
    primaryCurrency,
    currencyBreakdown,
    paypalAtRiskRows,
    recoveryEmailTemplate: buildRecoveryEmailTemplate(activePaypalCount, round2(paypalAtRiskMrr), primaryCurrency),
  };
}

export function buildRecoveryCsv(paypalRows) {
  const header = ['subscription_id', 'masked_customer', 'status', 'currency', 'monthly_mrr', 'annual_arr_risk', 'renews_at', 'action_required'];
  const lines = [header.join(',')];
  for (const r of paypalRows) {
    lines.push(
      [
        sanitizeCsvCell(r.id),
        sanitizeCsvCell(r.maskedEmail),
        sanitizeCsvCell(r.status),
        sanitizeCsvCell(r.currency || 'USD'),
        sanitizeCsvCell(r.mrrUsd.toFixed(2)),
        sanitizeCsvCell(r.arrUsd.toFixed(2)),
        sanitizeCsvCell(r.renewsAt),
        sanitizeCsvCell('Email customer to re-authorize payment before March 31, 2027'),
      ].join(',')
    );
  }
  return lines.join('\n');
}

function buildRecoveryEmailTemplate(count, mrrVal, primaryCurrency) {
  const summaryLine =
    count === 0
      ? '(Audit note: 0 active PayPal subscriptions detected — no PayPal outreach needed.)'
      : primaryCurrency === 'USD'
        ? `(Audit note: ${count} PayPal subscriptions totaling $${mrrVal.toFixed(2)}/mo MRR flagged for outreach)`
        : `(Audit note: ${count} PayPal subscriptions flagged across ${primaryCurrency} currencies)`;

  return `Subject: Quick action needed to keep your subscription active before March 31, 2027

Hi {{customer_first_name}},

Our current payment processor (Lemon Squeezy) is shutting down on March 31, 2027. Because your subscription is billed via PayPal, billing agreements cannot be transferred automatically to our new checkout provider.

To avoid any interruption to your account, please update your payment method in under 60 seconds using your secure billing link:
{{new_checkout_portal_url}}

Your plan price and billing cycle remain 100% unchanged — and as a thank-you for updating before March 15, we've applied a 1-month credit to your account.

Best regards,
{{founder_name}}
${summaryLine}`;
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
