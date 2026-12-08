import { describe, expect, it } from 'vitest';
import { prepareNormalizedRequest } from '../src/index.js';
import { createLocalRateProvider } from '../src/providers/index.js';

describe('createLocalRateProvider', () => {
  it('calculates CA state tax without taxing shipping', async () => {
    const provider = createLocalRateProvider();
    const req = prepareNormalizedRequest({
      items: [{ id: 'widget', quantity: 2, unitPriceCents: 1000 }],
      shippingCents: 500,
      shippingAddress: { country: 'US', state: 'California' },
    });

    const res = await provider.calculateTax(req);
    expect(res.subtotalCents).toBe(2000);
    expect(res.shippingTaxCents).toBe(0);
    expect(res.taxCents).toBe(145); // 2000 * 0.0725
    expect(res.totalCents).toBe(2645);
    expect(res.provider).toBe('local');
  });

  it('taxes shipping in TX and applies ZIP override when configured', async () => {
    const provider = createLocalRateProvider({
      zipRates: { '78701': 0.0825 },
    });
    const req = prepareNormalizedRequest({
      items: [{ id: 'widget', quantity: 1, unitPriceCents: 10000 }],
      shippingCents: 1000,
      shippingAddress: { country: 'US', state: 'TX', postalCode: '78701-0001' },
    });

    const res = await provider.calculateTax(req);
    expect(res.taxCents).toBe(825 + 83); // 825 item + round(82.5) = 83 shipping
    expect(res.shippingTaxCents).toBe(83);
    expect(res.totalCents).toBe(10000 + 1000 + 908);
  });

  it('returns 0 tax for zero-rate states like Oregon', async () => {
    const provider = createLocalRateProvider();
    const req = prepareNormalizedRequest({
      items: [{ id: 'widget', quantity: 1, unitPriceCents: 5000 }],
      shippingAddress: { country: 'US', state: 'OR' },
    });

    const res = await provider.calculateTax(req);
    expect(res.taxCents).toBe(0);
    expect(res.exemptReason).toBe('zero_rate_jurisdiction');
  });

  it('respects nexusStates, customerTaxExempt, and non-taxable items', async () => {
    const provider = createLocalRateProvider({ nexusStates: ['CA'] });

    const noNexus = await provider.calculateTax(
      prepareNormalizedRequest({
        items: [{ id: 'widget', quantity: 1, unitPriceCents: 5000 }],
        shippingAddress: { country: 'US', state: 'NY' },
      })
    );
    expect(noNexus.taxCents).toBe(0);
    expect(noNexus.exemptReason).toBe('no_nexus');

    const exemptCustomer = await provider.calculateTax(
      prepareNormalizedRequest({
        items: [{ id: 'widget', quantity: 1, unitPriceCents: 5000 }],
        shippingAddress: { country: 'US', state: 'CA' },
        customerTaxExempt: true,
      })
    );
    expect(exemptCustomer.taxCents).toBe(0);
    expect(exemptCustomer.exemptReason).toBe('customer_exempt');

    const mixedItems = await provider.calculateTax(
      prepareNormalizedRequest({
        items: [
          { id: 'shirt', quantity: 1, unitPriceCents: 2000, discountCents: 500 },
          { id: 'ebook', quantity: 1, unitPriceCents: 1000, taxable: false },
        ],
        orderDiscountCents: 300,
        shippingAddress: { country: 'US', state: 'CA' },
      })
    );
    // Shirt post-line = 1500, ebook post-line = 1000 -> total 2500.
    // Order discount 300 allocated 180 to shirt (1500/2500*300) and 120 to ebook.
    // Shirt taxable = 1500 - 180 = 1320. 1320 * 0.0725 = 95.7 -> 96.
    expect(mixedItems.taxableSubtotalCents).toBe(1320);
    expect(mixedItems.taxCents).toBe(96);
    expect(mixedItems.lineItems[1]?.taxCents).toBe(0);
  });
});
