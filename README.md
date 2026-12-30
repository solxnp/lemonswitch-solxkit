# LemonSwitch — Lemon Squeezy Shutdown Migration Calculator, PayPal CSV Auditor & Webhook Migrator

**Live Tool:** https://lemonswitch.solxkit.com/

Lemon Squeezy permanently closed new sign-ups on November 16, 2026 and ends all transaction processing and subscription renewals on **March 31, 2027**.

LemonSwitch is a 100% browser-local, zero-backend static toolkit built for indie hackers and SaaS founders migrating off Lemon Squeezy:

1. **24-Month MoR + Affiliate Bundled Cost Calculator**: Models true Year 1 and Year 2 costs across Stripe Managed Payments (exposing the Dec 1, 2027 promo cliff from 1.5% to 3.5%), Polar.sh, Creem.io, Paddle, and Dodo Payments — automatically bundling standalone affiliate replacements (Dub Partners, FirstPromoter, Rewardful) where native affiliates are missing.
2. **100% Browser-Local PayPal Subscription Churn Auditor**: Drop or paste your Lemon Squeezy subscriptions CSV in browser RAM (zero server upload) to quantify active PayPal MRR/ARR that will not auto-transfer, export a masked recovery CSV, and copy a ready-to-send card-switch email.
3. **Webhook Event & Signature Code Migrator**: Translates legacy Lemon Squeezy `X-Signature` webhook handlers into verified Node.js (Express/Next.js) and Python (FastAPI) code with constant-time HMAC signature validation.

## Quick Links

- Full Calculator & Migration Toolkit: https://lemonswitch.solxkit.com/
- Migrate to Polar.sh: https://lemonswitch.solxkit.com/migrate/polar.html
- Migrate to Stripe Managed Payments: https://lemonswitch.solxkit.com/migrate/stripe-managed.html
- Migrate to Creem.io: https://lemonswitch.solxkit.com/migrate/creem.html
- Migrate to Paddle: https://lemonswitch.solxkit.com/migrate/paddle.html
- Migrate to Dodo Payments: https://lemonswitch.solxkit.com/migrate/dodo-payments.html
- Replace Built-in Affiliates (Dub vs FirstPromoter vs Rewardful): https://lemonswitch.solxkit.com/migrate/affiliates-dub-firstpromoter-rewardful.html
- Methodology & Official Sources: https://lemonswitch.solxkit.com/methodology.html

## Local Development

```bash
npm run build
npm test
```
