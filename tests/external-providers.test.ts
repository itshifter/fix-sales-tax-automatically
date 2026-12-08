import { describe, expect, it, vi } from 'vitest';
import { TaxError, prepareNormalizedRequest } from '../src/index.js';
import {
  createAvalaraProvider,
  createStripeTaxProvider,
  createTaxJarProvider,
} from '../src/providers/index.js';

const sampleRequest = prepareNormalizedRequest({
  items: [{ id: 'sku-1', quantity: 2, unitPriceCents: 2500 }],
  shippingCents: 500,
  shippingAddress: {
    country: 'US',
    state: 'CA',
    city: 'Los Angeles',
    postalCode: '90001',
  },
  originAddress: {
    country: 'US',
    state: 'CA',
    postalCode: '94107',
  },
});

describe('External Tax Providers', () => {
  it('maps Stripe Tax API response into TaxCalculationResult', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          amount_total: 5975,
          tax_amount_exclusive: 475,
          shipping_cost: { amount: 500, amount_tax: 0 },
          line_items: {
            data: [{ reference: 'sku-1', amount: 5000, amount_tax: 475 }],
          },
          tax_breakdown: [
            {
              amount: 475,
              tax_rate_details: {
                percentage_decimal: '9.5',
                country: 'US',
                state: 'CA',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const provider = createStripeTaxProvider({ apiKey: 'sk_test_123', fetch: mockFetch });
    const res = await provider.calculateTax(sampleRequest);

    expect(res.provider).toBe('stripe');
    expect(res.taxCents).toBe(475);
    expect(res.totalCents).toBe(5975);
    expect(res.lineItems[0]?.taxCents).toBe(475);
    expect(res.jurisdictions[0]?.rate).toBeCloseTo(0.095);
  });

  it('maps TaxJar API response into TaxCalculationResult', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          tax: {
            amount_to_collect: 4.75,
            rate: 0.095,
            freight_taxable: false,
            breakdown: {
              state_tax_rate: 0.06,
              state_tax_collectable: 3.0,
              county_tax_rate: 0.035,
              county_tax_collectable: 1.75,
              line_items: [
                {
                  id: 'sku-1',
                  tax_collectable: 4.75,
                  combined_tax_rate: 0.095,
                  taxable_amount: 50.0,
                },
              ],
            },
          },
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const provider = createTaxJarProvider({ apiKey: 'tj_test_123', fetch: mockFetch });
    const res = await provider.calculateTax(sampleRequest);

    expect(res.provider).toBe('taxjar');
    expect(res.taxCents).toBe(475);
    expect(res.totalCents).toBe(5975);
    expect(res.jurisdictions).toHaveLength(2);
  });

  it('maps Avalara API response and throws TaxError on HTTP failure', async () => {
    const okFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          totalTax: 4.75,
          lines: [
            { lineNumber: 'sku-1', tax: 4.75, taxableAmount: 50 },
            { lineNumber: '__shipping__', tax: 0, taxableAmount: 0 },
          ],
          summary: [
            { jurisName: 'CALIFORNIA', jurisType: 'State', rate: 0.0725, tax: 3.63 },
          ],
        }),
        { status: 201 }
      );
    }) as unknown as typeof fetch;

    const provider = createAvalaraProvider({
      accountId: '123',
      licenseKey: 'abc',
      companyCode: 'DEFAULT',
      fetch: okFetch,
    });
    const res = await provider.calculateTax(sampleRequest);
    expect(res.provider).toBe('avalara');
    expect(res.taxCents).toBe(475);
    expect(res.totalCents).toBe(5975);

    const errFetch = vi.fn(async () => new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch;
    const failing = createAvalaraProvider({
      accountId: '123',
      licenseKey: 'bad',
      companyCode: 'DEFAULT',
      fetch: errFetch,
    });
    await expect(failing.calculateTax(sampleRequest)).rejects.toThrowError(TaxError);
  });
});
