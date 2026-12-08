# auto-sales-tax

Provider-agnostic sales tax plugin for **Node.js**, **Next.js**, and **React** apps. Automates cart & checkout tax calculation with cent-exact integer math, proportional discount allocation, address/ZIP normalization, nexus filtering, exemptions, TTL caching, and automatic provider fallback.

## Features

- **Provider-agnostic**: Swap between **Local US Rates** (zero external dependencies), **Stripe Tax**, **TaxJar**, or **Avalara AvaTax** with one line of config.
- **Cent-exact math**: All monetary values are integer cents (`unitPriceCents`, `shippingCents`, `orderDiscountCents`). Order-level discounts are allocated proportionally across line items using the largest-remainder method so totals never drift by a penny.
- **Address & ZIP normalization**: Converts `"California"` -> `"CA"`, `"USA"` -> `"US"`, and `"90210-1234"` -> `"90210"`.
- **Resilient**: Built-in `withCache` (TTL + LRU eviction) and `createFallbackProvider` so checkout never breaks if an external tax API goes down.
- **First-class Next.js & React helpers**: Drop-in App Router `POST` handler (`auto-sales-tax/next`) and debounced `useCartTax` hook (`auto-sales-tax/react`).

## Installation

Install directly from GitHub:

```bash
npm install github:itshifter/fix-sales-tax-automatically
```

## Quickstart (Node.js / Server)

```ts
import { createTaxPlugin } from 'auto-sales-tax';
import { createLocalRateProvider } from 'auto-sales-tax/providers';

const taxPlugin = createTaxPlugin({
  provider: createLocalRateProvider({
    zipRates: { '90210': 0.095 }, // optional local ZIP override
  }),
  nexusStates: ['CA', 'NY', 'TX'],
});

const result = await taxPlugin.calculateCartTax({
  items: [
    { id: 'shirt', quantity: 2, unitPriceCents: 2500 },
    { id: 'ebook', quantity: 1, unitPriceCents: 1500, taxable: false },
  ],
  orderDiscountCents: 500,
  shippingCents: 800,
  shippingAddress: {
    country: 'United States',
    state: 'California',
    postalCode: '90210-1234',
  },
});

console.log(result.taxCents, result.totalCents);
```

## Switching Providers (Stripe Tax, TaxJar, Avalara)

```ts
import { createTaxPlugin } from 'auto-sales-tax';
import {
  createStripeTaxProvider,
  createTaxJarProvider,
  createAvalaraProvider,
  createLocalRateProvider,
} from 'auto-sales-tax/providers';

// Example: Stripe Tax with local rate fallback
const taxPlugin = createTaxPlugin({
  provider: createStripeTaxProvider({ apiKey: process.env.STRIPE_SECRET_KEY! }),
  fallbackProvider: createLocalRateProvider(),
  cache: { ttlMs: 5 * 60_000, maxEntries: 500 },
});
```

## Next.js App Router API Route

```ts
// app/api/tax/calculate/route.ts
import { createTaxPlugin } from 'auto-sales-tax';
import { createLocalRateProvider } from 'auto-sales-tax/providers';
import { createTaxRouteHandler } from 'auto-sales-tax/next';

const taxPlugin = createTaxPlugin({
  provider: createLocalRateProvider(),
});

export const POST = createTaxRouteHandler(taxPlugin);
```

## React Checkout Hook

```tsx
'use client';

import { SalesTaxProvider, useCartTax } from 'auto-sales-tax/react';

function CheckoutSummary({ cart, address }) {
  const { result, loading, error } = useCartTax(
    {
      items: cart.items,
      shippingCents: cart.shippingCents,
      orderDiscountCents: cart.discountCents,
      shippingAddress: address,
    },
    { debounceMs: 250, enabled: Boolean(address.state) }
  );

  if (loading) return <p>Calculating tax...</p>;
  if (error) return <p>Tax error: {error.message}</p>;
  if (!result) return null;

  return (
    <div>
      <p>Tax: ${(result.taxCents / 100).toFixed(2)}</p>
      <p>Total: ${(result.totalCents / 100).toFixed(2)}</p>
    </div>
  );
}

export function App() {
  return (
    <SalesTaxProvider endpoint="/api/tax/calculate">
      {/* CheckoutSummary */}
    </SalesTaxProvider>
  );
}
```
