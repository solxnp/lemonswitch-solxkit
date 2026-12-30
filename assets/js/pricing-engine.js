/**
 * LemonSwitch Pricing Engine (Pure ES Module, zero external dependencies).
 * Models 12-month & 24-month bundled costs: Merchant of Record + Affiliate Replacement.
 */

export function clampNumber(value, min, max, fallback) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function normalizeInputs(raw = {}) {
  const monthlyRevenueUsd = clampNumber(raw.monthlyRevenueUsd, 0, 5000000, 5000);
  const aovUsd = clampNumber(raw.aovUsd, 1, 50000, 29);
  const intlCardPct = clampNumber(raw.intlCardPct, 0, 100, 45);
  const paypalPct = clampNumber(raw.paypalPct, 0, 100, 15);
  const avgTaxPct = clampNumber(raw.avgTaxPct, 0, 30, 8);
  const needsAffiliates = Boolean(raw.needsAffiliates ?? true);
  const affiliateRevPct = needsAffiliates ? clampNumber(raw.affiliateRevPct, 0, 100, 20) : 0;
  const affiliateCommissionPct = needsAffiliates ? clampNumber(raw.affiliateCommissionPct, 1, 60, 25) : 0;
  const needsLicenses = Boolean(raw.needsLicenses ?? true);
  const smpEligible = Boolean(raw.smpEligible ?? true);
  const billingCycle = raw.billingCycle === 'monthly' ? 'monthly' : 'annual';
  const affiliateToolChoice = ['cheapest', 'dub', 'firstpromoter', 'rewardful'].includes(raw.affiliateToolChoice)
    ? raw.affiliateToolChoice
    : 'cheapest';

  return {
    monthlyRevenueUsd,
    aovUsd,
    intlCardPct,
    paypalPct,
    avgTaxPct,
    needsAffiliates,
    affiliateRevPct,
    affiliateCommissionPct,
    needsLicenses,
    smpEligible,
    billingCycle,
    affiliateToolChoice,
  };
}

export function calculateAffiliateToolCost(tool, inputs) {
  if (!inputs.needsAffiliates) {
    return {
      toolId: tool.id,
      toolName: tool.name,
      tierName: 'Not Needed',
      exceedsPublicCap: false,
      monthlySubscriptionUsd: 0,
      monthlyPayoutFeeUsd: 0,
      monthlyTotalUsd: 0,
      annualTotalUsd: 0,
      twoYearTotalUsd: 0,
    };
  }

  const monthlyAffRev = inputs.monthlyRevenueUsd * (inputs.affiliateRevPct / 100);
  const annualAffPayout = monthlyAffRev * 12 * (inputs.affiliateCommissionPct / 100);

  let selectedTier = null;
  for (const tier of tool.tiers) {
    if (tier.maxAnnualPayoutUsd != null && annualAffPayout <= tier.maxAnnualPayoutUsd) {
      selectedTier = tier;
      break;
    }
    if (tier.maxMonthlyAffRevUsd != null && monthlyAffRev <= tier.maxMonthlyAffRevUsd) {
      selectedTier = tier;
      break;
    }
  }

  let exceedsPublicCap = false;
  if (!selectedTier) {
    selectedTier = tool.tiers[tool.tiers.length - 1];
    exceedsPublicCap = true;
  }

  const monthlySubscriptionUsd =
    inputs.billingCycle === 'annual' ? selectedTier.annualMonthlyUsd : selectedTier.monthlyUsd;
  const monthlyPayoutFeeUsd = (annualAffPayout / 12) * (tool.payoutFeePct || 0);
  const monthlyTotalUsd = monthlySubscriptionUsd + monthlyPayoutFeeUsd;

  return {
    toolId: tool.id,
    toolName: tool.name,
    tierName: exceedsPublicCap ? `${selectedTier.name}+ (Custom quote)` : selectedTier.name,
    exceedsPublicCap,
    monthlySubscriptionUsd: round2(monthlySubscriptionUsd),
    monthlyPayoutFeeUsd: round2(monthlyPayoutFeeUsd),
    monthlyTotalUsd: round2(monthlyTotalUsd),
    annualTotalUsd: round2(monthlyTotalUsd * 12),
    twoYearTotalUsd: round2(monthlyTotalUsd * 24),
  };
}

export function calculateBaselineCost(pricingData, inputs) {
  const base = pricingData.baseline;
  const ordersPerMonth = inputs.monthlyRevenueUsd > 0 ? inputs.monthlyRevenueUsd / inputs.aovUsd : 0;
  const feeBaseVolume = base.appliesToGrossWithTax
    ? inputs.monthlyRevenueUsd * (1 + inputs.avgTaxPct / 100)
    : inputs.monthlyRevenueUsd;

  const pctFee = feeBaseVolume * base.basePct;
  const fixedFee = ordersPerMonth * base.fixedFeeUsd;
  const intlFee = feeBaseVolume * (inputs.intlCardPct / 100) * (base.intlSurchargePct || 0);
  const paypalFee = feeBaseVolume * (inputs.paypalPct / 100) * (base.paypalSurchargePct || 0);
  const subFee = feeBaseVolume * (base.subscriptionSurchargePct || 0);
  const monthlyTotalUsd = pctFee + fixedFee + intlFee + paypalFee + subFee;

  return {
    id: base.id,
    name: base.name,
    ordersPerMonth: round2(ordersPerMonth),
    monthlyTotalUsd: round2(monthlyTotalUsd),
    year1TotalUsd: round2(monthlyTotalUsd * 12),
    year2TotalUsd: round2(monthlyTotalUsd * 12),
    twoYearTotalUsd: round2(monthlyTotalUsd * 24),
    effectiveRatePct: inputs.monthlyRevenueUsd > 0 ? round2((monthlyTotalUsd / inputs.monthlyRevenueUsd) * 100) : 0,
  };
}

function selectBestAffiliateAddon(pricingData, inputs) {
  const tools = Object.values(pricingData.affiliateTools);
  const allEstimates = tools.map((t) => calculateAffiliateToolCost(t, inputs));
  if (!inputs.needsAffiliates) {
    return { chosen: null, allEstimates };
  }
  if (inputs.affiliateToolChoice !== 'cheapest') {
    const picked = allEstimates.find((e) => e.toolId === inputs.affiliateToolChoice) || allEstimates[0];
    return { chosen: picked, allEstimates };
  }
  const sorted = [...allEstimates].sort((a, b) => a.annualTotalUsd - b.annualTotalUsd);
  return { chosen: sorted[0], allEstimates };
}

export function calculateProviderEstimate(provider, pricingData, inputs, affiliateAddon) {
  const ordersPerMonth = inputs.monthlyRevenueUsd > 0 ? inputs.monthlyRevenueUsd / inputs.aovUsd : 0;
  const feeBaseVolume = provider.appliesToGrossWithTax
    ? inputs.monthlyRevenueUsd * (1 + inputs.avgTaxPct / 100)
    : inputs.monthlyRevenueUsd;

  let year1MorMonthlyUsd = 0;
  let year2MorMonthlyUsd = 0;
  let selectedTierName = 'Standard';
  const extraNotes = [];

  if (provider.pricingModel === 'stripe-managed-promo') {
    const promoMonths = clampNumber(provider.promoMonthsInYear1, 0, 12, 11);
    const stdMonths = 12 - promoMonths;
    const baseStripeMonthly =
      feeBaseVolume * (provider.stripeCardPct + (inputs.intlCardPct / 100) * provider.intlSurchargePct) +
      ordersPerMonth * provider.stripeCardFixedUsd;
    const promoMonthTotal = baseStripeMonthly + feeBaseVolume * provider.promoMorPct;
    const stdMonthTotal = baseStripeMonthly + feeBaseVolume * provider.standardMorPct;

    year1MorMonthlyUsd = (promoMonthTotal * promoMonths + stdMonthTotal * stdMonths) / 12;
    year2MorMonthlyUsd = stdMonthTotal;
    selectedTierName = `1.5% Promo (${promoMonths}m) → 3.5% Standard`;
    extraNotes.push('Promo ends Dec 1, 2027 (+2.0% MoR jump in Year 2)');
  } else if (provider.pricingModel === 'tiered-mor') {
    let best = null;
    for (const tier of provider.tiers) {
      const monthly =
        tier.monthlyFeeUsd +
        feeBaseVolume * (tier.pct + (inputs.intlCardPct / 100) * (provider.intlSurchargePct || 0)) +
        ordersPerMonth * tier.fixedUsd;
      if (!best || monthly < best.monthly) {
        best = { tier, monthly };
      }
    }
    year1MorMonthlyUsd = best.monthly;
    year2MorMonthlyUsd = best.monthly;
    selectedTierName = `${best.tier.name} ($${best.tier.monthlyFeeUsd}/mo)`;
  } else {
    const basePctFee = feeBaseVolume * provider.basePct;
    const fixedFee = ordersPerMonth * provider.fixedFeeUsd;
    const intlFee = feeBaseVolume * (inputs.intlCardPct / 100) * (provider.intlSurchargePct || 0);
    const paypalFee = feeBaseVolume * (inputs.paypalPct / 100) * (provider.paypalSurchargePct || 0);
    const subFee = feeBaseVolume * (provider.subscriptionSurchargePct || 0);

    let builtInAffFee = 0;
    if (provider.hasBuiltInAffiliates && inputs.needsAffiliates) {
      builtInAffFee = feeBaseVolume * (inputs.affiliateRevPct / 100) * (provider.builtInAffiliateSurchargePct || 0);
      extraNotes.push('Includes +2% built-in affiliate split ($0 monthly SaaS)');
    }

    let payoutFee = 0;
    if (provider.payoutPct && inputs.monthlyRevenueUsd > 0) {
      const netEst = Math.max(0, inputs.monthlyRevenueUsd - (basePctFee + fixedFee + builtInAffFee));
      payoutFee = Math.max(provider.payoutMinUsd || 0, netEst * provider.payoutPct);
      extraNotes.push(`Includes est. wire payout fee (max $${provider.payoutMinUsd} or ${(provider.payoutPct * 100).toFixed(0)}%)`);
    } else if (provider.id === 'dodo-payments' && inputs.monthlyRevenueUsd > 0 && inputs.monthlyRevenueUsd < 1000) {
      payoutFee = 5;
      extraNotes.push('Includes $5 payout fee for monthly volume under $1,000');
    }

    year1MorMonthlyUsd = basePctFee + fixedFee + intlFee + paypalFee + subFee + builtInAffFee + payoutFee;
    year2MorMonthlyUsd = year1MorMonthlyUsd;
    selectedTierName = `${(provider.basePct * 100).toFixed(1)}% + $${provider.fixedFeeUsd.toFixed(2)}`;
  }

  let affiliateMonthlyUsd = 0;
  let affiliateBundleLabel = 'Not needed';
  if (inputs.needsAffiliates) {
    if (provider.hasBuiltInAffiliates) {
      affiliateBundleLabel = 'Built-in (+2% rev split)';
    } else if (affiliateAddon) {
      affiliateMonthlyUsd = affiliateAddon.monthlyTotalUsd;
      affiliateBundleLabel = `+ ${affiliateAddon.toolName} (${affiliateAddon.tierName}: $${affiliateAddon.monthlyTotalUsd.toFixed(0)}/mo)`;
      if (affiliateAddon.exceedsPublicCap) {
        extraNotes.push(`${affiliateAddon.toolName} exceeds public tier cap (custom enterprise quote)`);
      }
    }
  }

  const year1MonthlyTotalUsd = year1MorMonthlyUsd + affiliateMonthlyUsd;
  const year2MonthlyTotalUsd = year2MorMonthlyUsd + affiliateMonthlyUsd;
  const year1TotalUsd = year1MonthlyTotalUsd * 12;
  const year2TotalUsd = year2MonthlyTotalUsd * 12;
  const twoYearTotalUsd = year1TotalUsd + year2TotalUsd;

  const missingGaps = [];
  if (inputs.needsLicenses && !provider.hasBuiltInLicenses) {
    missingGaps.push('No native License Keys');
  }
  if (inputs.paypalPct > 0 && !provider.supportsPaypalSubscriptions) {
    missingGaps.push('No native PayPal checkout');
  }
  if (provider.id === 'stripe-managed' && !inputs.smpEligible) {
    missingGaps.push('Outside ~37 Stripe Managed countries');
  }

  const eligible = !(provider.id === 'stripe-managed' && !inputs.smpEligible);

  return {
    id: provider.id,
    name: provider.name,
    shortName: provider.shortName,
    selectedTierName,
    eligible,
    year1MorMonthlyUsd: round2(year1MorMonthlyUsd),
    year2MorMonthlyUsd: round2(year2MorMonthlyUsd),
    affiliateMonthlyUsd: round2(affiliateMonthlyUsd),
    affiliateBundleLabel,
    year1MonthlyTotalUsd: round2(year1MonthlyTotalUsd),
    year2MonthlyTotalUsd: round2(year2MonthlyTotalUsd),
    year1TotalUsd: round2(year1TotalUsd),
    year2TotalUsd: round2(year2TotalUsd),
    twoYearTotalUsd: round2(twoYearTotalUsd),
    year1EffectiveRatePct:
      inputs.monthlyRevenueUsd > 0 ? round2((year1MonthlyTotalUsd / inputs.monthlyRevenueUsd) * 100) : 0,
    year2EffectiveRatePct:
      inputs.monthlyRevenueUsd > 0 ? round2((year2MonthlyTotalUsd / inputs.monthlyRevenueUsd) * 100) : 0,
    missingGaps,
    extraNotes,
  };
}

export function compareAllProviders(pricingData, rawInputs = {}) {
  const inputs = normalizeInputs(rawInputs);
  const baseline = calculateBaselineCost(pricingData, inputs);
  const { chosen: affiliateAddon, allEstimates: affiliateEstimates } = selectBestAffiliateAddon(pricingData, inputs);

  const estimates = Object.values(pricingData.providers).map((provider) => {
    const est = calculateProviderEstimate(provider, pricingData, inputs, affiliateAddon);
    return {
      ...est,
      year1DeltaVsBaselineUsd: round2(est.year1TotalUsd - baseline.year1TotalUsd),
      twoYearDeltaVsBaselineUsd: round2(est.twoYearTotalUsd - baseline.twoYearTotalUsd),
    };
  });

  // Sort eligible providers first, then strictly by 24-month bundled cost
  estimates.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    return a.twoYearTotalUsd - b.twoYearTotalUsd;
  });

  return {
    inputs,
    baseline,
    affiliateAddon,
    affiliateEstimates,
    estimates,
    winner: estimates.find((e) => e.eligible) || estimates[0],
  };
}

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
