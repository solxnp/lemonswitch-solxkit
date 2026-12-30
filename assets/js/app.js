/**
 * LemonSwitch Frontend Controller (Zero inline JS, strict CSP compliant).
 */
import { compareAllProviders } from './pricing-engine.js';
import { SAMPLE_CSV, auditSubscriptionCsv, buildRecoveryCsv } from './csv-auditor.js';
import { generateWebhookMigration } from './webhook-migrator.js';

const MAX_CSV_BYTES = 25 * 1024 * 1024; // 25 MB browser-safety limit

function fmtUsd(val) {
  return `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function fmtUsdExact(val) {
  return `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function createBadge(text, cls) {
  const span = document.createElement('span');
  span.className = `badge ${cls}`;
  span.textContent = text;
  return span;
}

async function copyText(text, btn) {
  if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent || 'Copy';
  const orig = btn.dataset.origLabel;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied!';
  } catch {
    btn.textContent = 'Copy manually';
  }
  if (btn._copyTimer) clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    btn.textContent = orig;
  }, 1500);
}

function relForLink(linkMeta) {
  return linkMeta?.isSponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
}

async function boot() {
  const root = document.getElementById('lemonswitch-app');
  if (!root) return;

  const base = root.dataset.base || '.';
  const compareIds = (root.dataset.compare || '').split(',').filter(Boolean);
  const focusProvider = root.dataset.provider || '';

  const [pricingRes, affRes] = await Promise.all([
    fetch(`${base}/data/pricing.json`),
    fetch(`${base}/data/affiliates.json`),
  ]);
  if (!pricingRes.ok || !affRes.ok) {
    throw new Error('Failed to load pricing or partner metadata');
  }
  const pricingData = await pricingRes.json();
  const affiliatesData = await affRes.json();

  // Dynamic countdown pill (preserves March 31, 2027 date)
  const countdownEl = document.getElementById('shutdownDaysLeft');
  if (countdownEl) {
    const deadline = new Date(`${pricingData.shutdownDate}T23:59:59Z`).getTime();
    const days = Math.max(0, Math.ceil((deadline - Date.now()) / (1000 * 60 * 60 * 24)));
    countdownEl.textContent = days > 0 ? `Mar 31, 2027 (${days}d left)` : 'Shut down Mar 31, 2027';
  }

  // 1. Calculator bindings
  const revInput = document.getElementById('monthlyRevInput');
  const aovInput = document.getElementById('aovInput');
  const intlInput = document.getElementById('intlPctInput');
  const paypalInput = document.getElementById('paypalPctInput');
  const taxInput = document.getElementById('taxPctInput');
  const affToolSelect = document.getElementById('affToolSelect');
  const affRevPctInput = document.getElementById('affRevPctInput');
  const needsAffCheck = document.getElementById('needsAffCheck');
  const needsLicenseCheck = document.getElementById('needsLicenseCheck');
  const smpEligibleCheck = document.getElementById('smpEligibleCheck');
  const billingSelect = document.getElementById('billingCycleSelect');

  const summaryBanner = document.getElementById('calcSummaryBanner');
  const tbody = document.getElementById('calcTableBody');
  const affGrid = document.getElementById('affCompareGrid');

  function renderCalculator() {
    const result = compareAllProviders(pricingData, {
      monthlyRevenueUsd: revInput?.value,
      aovUsd: aovInput?.value,
      intlCardPct: intlInput?.value,
      paypalPct: paypalInput?.value,
      avgTaxPct: taxInput?.value,
      affiliateToolChoice: affToolSelect?.value,
      affiliateRevPct: affRevPctInput?.value,
      needsAffiliates: needsAffCheck?.checked,
      needsLicenses: needsLicenseCheck?.checked,
      smpEligible: smpEligibleCheck?.checked,
      billingCycle: billingSelect?.value,
    });

    const displayed =
      compareIds.length > 0
        ? result.estimates.filter((e) => compareIds.includes(e.id))
        : result.estimates;

    if (summaryBanner && result.winner) {
      const winner = displayed.find((e) => e.eligible) || result.winner;
      const savings2y = result.baseline.twoYearTotalUsd - winner.twoYearTotalUsd;
      const diffText =
        savings2y > 0
          ? `saves ~${fmtUsd(savings2y)} over 24 months vs. old Lemon Squeezy fees`
          : savings2y === 0
            ? 'matches legacy Lemon Squeezy 24-month fees ($0 diff)'
            : `costs ~${fmtUsd(Math.abs(savings2y))} more over 24 months once replacement affiliate tooling is bundled`;
      summaryBanner.textContent = `Lowest 24-month bundled stack: ${winner.name} (${fmtUsd(winner.year1TotalUsd)} Year 1 / ${fmtUsd(winner.twoYearTotalUsd)} 24-month total, ${diffText}).`;
      summaryBanner.className = savings2y >= 0 ? 'summary-banner' : 'summary-banner warn';
    }

    if (tbody) {
      clearEl(tbody);
      displayed.forEach((row, idx) => {
        const tr = document.createElement('tr');
        if (idx === 0 && row.eligible) tr.className = 'winner-row';

        // Col 1: Provider
        const tdName = document.createElement('td');
        const strong = document.createElement('strong');
        strong.textContent = row.name;
        tdName.appendChild(strong);
        const tierDiv = document.createElement('div');
        tierDiv.className = 'small-note';
        tierDiv.textContent = row.selectedTierName;
        tdName.appendChild(tierDiv);
        if (idx === 0 && row.eligible) {
          tdName.appendChild(createBadge('Lowest 24m TCO', 'badge-best'));
        }
        if (!row.eligible) {
          tdName.appendChild(createBadge('Region Ineligible', 'badge-danger'));
        }
        if (focusProvider && row.id === focusProvider) {
          tdName.appendChild(createBadge('Selected Guide', 'badge-info'));
        }
        tr.appendChild(tdName);

        // Col 2: Affiliate Bundle & Notes
        const tdAff = document.createElement('td');
        tdAff.textContent = row.affiliateBundleLabel;
        row.extraNotes.forEach((note) => {
          const noteDiv = document.createElement('div');
          noteDiv.className = 'small-note';
          noteDiv.textContent = note;
          tdAff.appendChild(noteDiv);
        });
        row.missingGaps.forEach((gap) => {
          tdAff.appendChild(document.createElement('br'));
          tdAff.appendChild(createBadge(gap, 'badge-warn'));
        });
        tr.appendChild(tdAff);

        // Col 3: Year 1
        const tdY1 = document.createElement('td');
        tdY1.textContent = `${fmtUsd(row.year1TotalUsd)}/yr`;
        const y1Sub = document.createElement('div');
        y1Sub.className = 'small-note';
        y1Sub.textContent = `${row.year1EffectiveRatePct.toFixed(2)}% eff. rate`;
        tdY1.appendChild(y1Sub);
        tr.appendChild(tdY1);

        // Col 4: Year 2
        const tdY2 = document.createElement('td');
        tdY2.textContent = `${fmtUsd(row.year2TotalUsd)}/yr`;
        const y2Sub = document.createElement('div');
        y2Sub.className = 'small-note';
        y2Sub.textContent = `${row.year2EffectiveRatePct.toFixed(2)}% eff. rate`;
        tdY2.appendChild(y2Sub);
        tr.appendChild(tdY2);

        // Col 5: 24-month total
        const td24 = document.createElement('td');
        const b24 = document.createElement('strong');
        b24.textContent = fmtUsd(row.twoYearTotalUsd);
        td24.appendChild(b24);
        const d24 = document.createElement('div');
        d24.className = 'small-note';
        const delta = row.twoYearDeltaVsBaselineUsd;
        d24.textContent =
          delta < 0
            ? `Save ${fmtUsd(Math.abs(delta))} vs LS`
            : delta === 0
              ? 'Matches LS ($0 diff)'
              : `+${fmtUsd(delta)} vs LS`;
        td24.appendChild(d24);
        tr.appendChild(td24);

        // Col 6: CTA
        const tdCta = document.createElement('td');
        const linkMeta = affiliatesData.links[row.id];
        if (linkMeta) {
          const a = document.createElement('a');
          a.href = linkMeta.url;
          a.target = '_blank';
          a.rel = relForLink(linkMeta);
          a.className = idx === 0 && row.eligible ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
          a.textContent = linkMeta.ctaLabel;
          tdCta.appendChild(a);
        }
        tr.appendChild(tdCta);

        tbody.appendChild(tr);
      });
    }

    if (affGrid) {
      clearEl(affGrid);
      result.affiliateEstimates.forEach((est) => {
        const meta = pricingData.affiliateTools[est.toolId];
        const linkMeta = affiliatesData.links[est.toolId];
        const card = document.createElement('div');
        card.className = 'aff-card';

        const top = document.createElement('div');
        const h3 = document.createElement('h3');
        h3.textContent = est.toolName;
        top.appendChild(h3);
        if (meta?.recommendedByLemonSqueezy) {
          top.appendChild(createBadge('Official LS Affiliate Path', 'badge-best'));
        }
        if (est.exceedsPublicCap) {
          top.appendChild(createBadge('Custom Quote Volume', 'badge-warn'));
        }
        const priceEl = document.createElement('div');
        priceEl.className = 'aff-price';
        priceEl.textContent = result.inputs.needsAffiliates
          ? `${fmtUsdExact(est.monthlyTotalUsd)}/mo (${est.tierName})`
          : '$0/mo (Disabled)';
        top.appendChild(priceEl);

        const desc = document.createElement('p');
        desc.textContent = meta?.bestFor || '';
        top.appendChild(desc);

        card.appendChild(top);

        if (linkMeta) {
          const a = document.createElement('a');
          a.href = linkMeta.url;
          a.target = '_blank';
          a.rel = relForLink(linkMeta);
          a.className = 'btn btn-primary btn-sm';
          a.textContent = linkMeta.ctaLabel;
          card.appendChild(a);
        }
        affGrid.appendChild(card);
      });
    }
  }

  [
    revInput,
    aovInput,
    intlInput,
    paypalInput,
    taxInput,
    affToolSelect,
    affRevPctInput,
    needsAffCheck,
    needsLicenseCheck,
    smpEligibleCheck,
    billingSelect,
  ].forEach((el) => {
    if (el) {
      el.addEventListener('input', renderCalculator);
      el.addEventListener('change', renderCalculator);
    }
  });
  renderCalculator();

  // 2. Local CSV PayPal Churn Auditor
  const csvFileInput = document.getElementById('csvFileInput');
  const csvTextarea = document.getElementById('csvTextarea');
  const runAuditBtn = document.getElementById('runCsvAuditBtn');
  const loadSampleBtn = document.getElementById('loadSampleCsvBtn');
  const downloadRecoveryBtn = document.getElementById('downloadRecoveryCsvBtn');
  const copyEmailBtn = document.getElementById('copyRecoveryEmailBtn');
  const csvOutputBox = document.getElementById('csvAuditOutput');
  const csvErrorBox = document.getElementById('csvAuditError');
  const csvWarnBox = document.getElementById('csvAuditWarn');
  const recoveryEmailPre = document.getElementById('recoveryEmailPre');

  let lastAudit = null;

  function showCsvError(msg) {
    if (csvErrorBox) {
      csvErrorBox.textContent = msg;
      csvErrorBox.classList.remove('hidden');
    }
    if (csvOutputBox) csvOutputBox.classList.add('hidden');
  }

  function runCsvAudit() {
    if (!csvTextarea || !csvOutputBox) return;
    const res = auditSubscriptionCsv(csvTextarea.value);
    if (!res.ok) {
      showCsvError(res.error);
      return;
    }
    lastAudit = res;
    if (csvErrorBox) csvErrorBox.classList.add('hidden');
    csvOutputBox.classList.remove('hidden');

    const warnings = [];
    if (res.truncated) {
      warnings.push('Large CSV capped at 50,000 rows in browser memory. Split your export file to audit remaining rows.');
    }
    if (res.unclosedQuotes) {
      warnings.push('Detected an unclosed double-quote in CSV input. Check row formatting for accuracy.');
    }
    if (res.mixedCurrencies) {
      const breakdown = res.currencyBreakdown.map((b) => `${b.currency} ${b.mrr.toFixed(2)}/mo`).join(', ');
      warnings.push(`Multiple currencies detected (${res.currencies.join(', ')}). PayPal MRR by currency: ${breakdown || '0'}.`);
    }
    if (res.paypalAtRiskRows.length > 50) {
      warnings.push(`Showing top 50 of ${res.paypalAtRiskRows.length} at-risk PayPal rows below. Download the CSV for the full masked list.`);
    }
    if (csvWarnBox) {
      if (warnings.length > 0) {
        csvWarnBox.textContent = warnings.join(' ');
        csvWarnBox.classList.remove('hidden');
      } else {
        csvWarnBox.classList.add('hidden');
      }
    }

    const mrrLabel = res.mixedCurrencies
      ? `${res.paypalAtRiskMrr.toFixed(2)} (Mixed FX)`
      : `${res.primaryCurrency === 'USD' ? '$' : `${res.primaryCurrency} `}${res.paypalAtRiskMrr.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mo`;
    const arrLabel = res.mixedCurrencies
      ? `${res.paypalAtRiskArr.toFixed(0)} (Mixed FX)`
      : `${res.primaryCurrency === 'USD' ? '$' : `${res.primaryCurrency} `}${Math.round(res.paypalAtRiskArr).toLocaleString('en-US')}/yr`;

    const statsEl = document.getElementById('csvAuditStats');
    if (statsEl) {
      clearEl(statsEl);
      const pills = [
        ['Active Subscriptions', `${res.activeCount} (${res.activeCardCount} Card / ${res.activePaypalCount} PayPal)`, ''],
        ['PayPal MRR At Risk', `${mrrLabel} (${res.paypalShareOfMrrPct}%)`, res.activePaypalCount > 0 ? 'danger' : 'green'],
        ['Annual ARR At Risk', arrLabel, res.activePaypalCount > 0 ? 'danger' : 'green'],
        ['Privacy Mode', '100% Local RAM (0 bytes sent)', 'green'],
      ];
      pills.forEach(([label, value, cls]) => {
        const pill = document.createElement('div');
        pill.className = 'stat-pill';
        const l = document.createElement('div');
        l.className = 'label';
        l.textContent = label;
        const v = document.createElement('div');
        v.className = `value ${cls}`;
        v.textContent = value;
        pill.appendChild(l);
        pill.appendChild(v);
        statsEl.appendChild(pill);
      });
    }

    if (downloadRecoveryBtn) {
      downloadRecoveryBtn.disabled = res.paypalAtRiskRows.length === 0;
    }

    const listBody = document.getElementById('csvPaypalTableBody');
    if (listBody) {
      clearEl(listBody);
      if (res.paypalAtRiskRows.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.textContent = 'Great news: 0 active PayPal subscriptions detected in this CSV.';
        tr.appendChild(td);
        listBody.appendChild(tr);
      } else {
        res.paypalAtRiskRows.slice(0, 50).forEach((row) => {
          const tr = document.createElement('tr');
          const mrrText = `${row.currency === 'USD' ? '$' : `${row.currency} `}${row.mrrUsd.toFixed(2)}/mo`;
          [row.id, row.maskedEmail, row.status, mrrText, row.renewsAt].forEach((val) => {
            const td = document.createElement('td');
            td.textContent = val;
            tr.appendChild(td);
          });
          listBody.appendChild(tr);
        });
      }
    }

    if (recoveryEmailPre) {
      recoveryEmailPre.textContent = res.recoveryEmailTemplate;
    }
  }

  if (csvFileInput) {
    csvFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file || !csvTextarea) return;
      if (file.size > MAX_CSV_BYTES) {
        showCsvError('File exceeds 25 MB browser safety limit. Split the CSV export into smaller batches first.');
        return;
      }
      try {
        const text = await file.text();
        csvTextarea.value = text;
        runCsvAudit();
      } catch {
        showCsvError('Unable to read the selected file locally. Try pasting the CSV rows instead.');
      }
    });
  }
  if (runAuditBtn) runAuditBtn.addEventListener('click', runCsvAudit);
  if (loadSampleBtn) {
    loadSampleBtn.addEventListener('click', () => {
      if (csvTextarea) csvTextarea.value = SAMPLE_CSV;
      runCsvAudit();
    });
  }
  if (downloadRecoveryBtn) {
    downloadRecoveryBtn.addEventListener('click', () => {
      if (!lastAudit || !lastAudit.paypalAtRiskRows.length) return;
      const csv = buildRecoveryCsv(lastAudit.paypalAtRiskRows);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lemonsqueezy-paypal-recovery-list.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  if (copyEmailBtn && recoveryEmailPre) {
    copyEmailBtn.addEventListener('click', () => copyText(recoveryEmailPre.textContent || '', copyEmailBtn));
  }

  // 3. Webhook Code Migrator
  const whProviderSelect = document.getElementById('whProviderSelect');
  const whLangSelect = document.getElementById('whLangSelect');
  const whSourceInput = document.getElementById('whSourceInput');
  const whCodePre = document.getElementById('whCodeOutput');
  const whNoteEl = document.getElementById('whNoteOutput');
  const copyWhBtn = document.getElementById('copyWhCodeBtn');

  const defaultWhProvider = focusProvider || compareIds[0] || '';
  if (defaultWhProvider && whProviderSelect && Array.from(whProviderSelect.options).some((o) => o.value === defaultWhProvider)) {
    whProviderSelect.value = defaultWhProvider;
  }

  function renderWebhook() {
    if (!whCodePre) return;
    const out = generateWebhookMigration({
      targetProvider: whProviderSelect?.value || 'polar',
      language: whLangSelect?.value || 'node',
      sourceCode: whSourceInput?.value || '',
    });
    whCodePre.textContent = out.code;
    if (whNoteEl) {
      whNoteEl.textContent = `Signature header: ${out.signatureHeader} — ${out.note}`;
    }
  }

  [whProviderSelect, whLangSelect, whSourceInput].forEach((el) => {
    if (el) {
      el.addEventListener('input', renderWebhook);
      el.addEventListener('change', renderWebhook);
    }
  });
  if (copyWhBtn && whCodePre) {
    copyWhBtn.addEventListener('click', () => copyText(whCodePre.textContent || '', copyWhBtn));
  }
  renderWebhook();
}

boot().catch((err) => {
  console.error('LemonSwitch boot error:', err);
  const banner = document.getElementById('calcSummaryBanner');
  if (banner) {
    banner.textContent = 'Could not load pricing data. Refresh the page or check your network connection.';
    banner.className = 'summary-banner warn';
  }
});
