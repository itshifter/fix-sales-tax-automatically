import { roundTaxCents } from '../math.js';
import {
  LineItemTaxBreakdown,
  NormalizedTaxRequest,
  TaxCalculationResult,
  TaxError,
  TaxJurisdictionBreakdown,
  TaxProvider,
} from '../types.js';

export interface TaxJarProviderOptions {
  apiKey: string;
  apiBaseUrl?: string;
  fetch?: typeof globalThis.fetch;
}

interface TaxJarResponse {
  tax: {
    amount_to_collect: number;
    rate: number;
    freight_taxable: boolean;
    breakdown?: {
      shipping?: {
        tax_collectable?: number;
      };
      state_tax_rate?: number;
      state_tax_collectable?: number;
      county_tax_rate?: number;
      county_tax_collectable?: number;
      city_tax_rate?: number;
      city_tax_collectable?: number;
      special_district_tax_rate?: number;
      special_tax_collectable?: number;
      line_items?: Array<{
        id: string;
        tax_collectable: number;
        combined_tax_rate: number;
        taxable_amount: number;
      }>;
    };
  };
}

function centsToDollars(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function dollarsToCents(dollars: number | undefined): number {
  if (dollars === undefined || !Number.isFinite(dollars)) return 0;
  return roundTaxCents(dollars * 100, 'half-up');
}

/**
 * Creates a TaxJar `/v2/taxes` API adapter.
 */
export function createTaxJarProvider(options: TaxJarProviderOptions): TaxProvider {
  if (!options.apiKey) {
    throw new TaxError('CONFIG_ERROR', 'TaxJar provider requires an apiKey.');
  }

  const baseUrl = (options.apiBaseUrl ?? 'https://api.taxjar.com').replace(/\/+$/, '');
  const fetchFn = options.fetch ?? globalThis.fetch;

  return {
    name: 'taxjar',

    async calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult> {
      const payload = {
        from_country: request.originAddress?.country,
        from_zip: request.originAddress?.postalCode,
        from_state: request.originAddress?.state,
        from_city: request.originAddress?.city,
        from_street: request.originAddress?.line1,
        to_country: request.shippingAddress.country,
        to_zip: request.shippingAddress.postalCode,
        to_state: request.shippingAddress.state,
        to_city: request.shippingAddress.city,
        to_street: request.shippingAddress.line1,
        shipping: centsToDollars(request.shippingCents),
        ...(request.customerTaxExempt ? { exemption_type: 'other' } : {}),
        line_items: request.items.map((item) => ({
          id: item.id,
          quantity: item.quantity,
          unit_price: centsToDollars(item.unitPriceCents),
          discount: centsToDollars(item.discountCents),
          ...(item.taxCode ? { product_tax_code: item.taxCode } : {}),
        })),
      };

      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/v2/taxes`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        throw new TaxError('PROVIDER_ERROR', 'Failed to reach TaxJar API.', err);
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new TaxError(
          'PROVIDER_ERROR',
          `TaxJar API returned HTTP ${response.status}: ${bodyText}`
        );
      }

      const data = (await response.json()) as TaxJarResponse;
      const tax = data.tax;
      const breakdown = tax.breakdown;
      const tjLines = breakdown?.line_items ?? [];

      const lineItems: LineItemTaxBreakdown[] = request.items.map((item, idx) => {
        const matched = tjLines.find((l) => l.id === item.id) ?? tjLines[idx];
        const taxCents = dollarsToCents(matched?.tax_collectable);
        return {
          id: item.id,
          subtotalCents: item.subtotalCents,
          discountCents: item.discountCents,
          taxableAmountCents: item.taxableAmountCents,
          taxCents,
          effectiveRate: matched?.combined_tax_rate ?? tax.rate,
          taxable: item.taxable,
        };
      });

      const shippingTaxCents = dollarsToCents(breakdown?.shipping?.tax_collectable);
      const taxCents = dollarsToCents(tax.amount_to_collect);
      const netMerchandise = request.subtotalCents - request.discountCents;
      const totalCents = netMerchandise + request.shippingCents + taxCents;

      const jurisdictions: TaxJurisdictionBreakdown[] = [];
      if (breakdown?.state_tax_collectable) {
        jurisdictions.push({
          name: request.shippingAddress.state ?? 'State',
          type: 'state',
          rate: breakdown.state_tax_rate ?? 0,
          taxCents: dollarsToCents(breakdown.state_tax_collectable),
        });
      }
      if (breakdown?.county_tax_collectable) {
        jurisdictions.push({
          name: 'County',
          type: 'county',
          rate: breakdown.county_tax_rate ?? 0,
          taxCents: dollarsToCents(breakdown.county_tax_collectable),
        });
      }
      if (breakdown?.city_tax_collectable) {
        jurisdictions.push({
          name: request.shippingAddress.city ?? 'City',
          type: 'city',
          rate: breakdown.city_tax_rate ?? 0,
          taxCents: dollarsToCents(breakdown.city_tax_collectable),
        });
      }
      if (breakdown?.special_tax_collectable) {
        jurisdictions.push({
          name: 'Special District',
          type: 'special',
          rate: breakdown.special_district_tax_rate ?? 0,
          taxCents: dollarsToCents(breakdown.special_tax_collectable),
        });
      }

      return {
        currency: request.currency,
        subtotalCents: request.subtotalCents,
        discountCents: request.discountCents,
        taxableSubtotalCents: request.taxableSubtotalCents,
        shippingCents: request.shippingCents,
        shippingTaxCents,
        taxCents,
        totalCents,
        effectiveRate: tax.rate,
        lineItems,
        jurisdictions,
        provider: 'taxjar',
      };
    },
  };
}
