import { roundTaxCents } from '../math.js';
import {
  LineItemTaxBreakdown,
  NormalizedTaxRequest,
  TaxCalculationResult,
  TaxError,
  TaxJurisdictionBreakdown,
  TaxProvider,
} from '../types.js';

export interface AvalaraProviderOptions {
  accountId: string;
  licenseKey: string;
  companyCode: string;
  environment?: 'sandbox' | 'production';
  apiBaseUrl?: string;
  fetch?: typeof globalThis.fetch;
}

interface AvalaraTransactionResponse {
  totalTax: number;
  lines?: Array<{
    lineNumber: string;
    tax: number;
    taxableAmount: number;
  }>;
  summary?: Array<{
    jurisName: string;
    jurisType: string;
    rate: number;
    tax: number;
  }>;
}

function centsToDollars(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function dollarsToCents(dollars: number | undefined): number {
  if (dollars === undefined || !Number.isFinite(dollars)) return 0;
  return roundTaxCents(dollars * 100, 'half-up');
}

function mapJurisType(jurisType: string): TaxJurisdictionBreakdown['type'] {
  const lower = jurisType.toLowerCase();
  if (lower.includes('state')) return 'state';
  if (lower.includes('county')) return 'county';
  if (lower.includes('city')) return 'city';
  if (lower.includes('country')) return 'country';
  return 'special';
}

/**
 * Creates an Avalara AvaTax `/api/v2/transactions/create` adapter (uses `SalesOrder` quotes).
 */
export function createAvalaraProvider(options: AvalaraProviderOptions): TaxProvider {
  if (!options.accountId || !options.licenseKey || !options.companyCode) {
    throw new TaxError(
      'CONFIG_ERROR',
      'Avalara provider requires accountId, licenseKey, and companyCode.'
    );
  }

  const defaultBase =
    options.environment === 'production'
      ? 'https://rest.avatax.com'
      : 'https://sandbox-rest.avatax.com';
  const baseUrl = (options.apiBaseUrl ?? defaultBase).replace(/\/+$/, '');
  const fetchFn = options.fetch ?? globalThis.fetch;
  const authToken = btoa(`${options.accountId}:${options.licenseKey}`);

  return {
    name: 'avalara',

    async calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult> {
      const lines = request.items.map((item) => ({
        number: item.id,
        quantity: item.quantity,
        amount: centsToDollars(Math.max(0, item.subtotalCents - item.discountCents)),
        ...(item.taxCode ? { taxCode: item.taxCode } : {}),
        ...(item.description ? { description: item.description } : {}),
      }));

      if (request.shippingCents > 0) {
        lines.push({
          number: '__shipping__',
          quantity: 1,
          amount: centsToDollars(request.shippingCents),
          taxCode: 'FR',
          description: 'Shipping',
        });
      }

      const payload = {
        type: 'SalesOrder',
        companyCode: options.companyCode,
        date: new Date().toISOString().slice(0, 10),
        customerCode: request.exemptionCertificateId ?? 'CART_CUSTOMER',
        currencyCode: request.currency,
        ...(request.customerTaxExempt ? { exemptionNo: request.exemptionCertificateId ?? 'EXEMPT' } : {}),
        addresses: {
          shipTo: {
            line1: request.shippingAddress.line1,
            city: request.shippingAddress.city,
            region: request.shippingAddress.state,
            country: request.shippingAddress.country,
            postalCode: request.shippingAddress.postalCode,
          },
          ...(request.originAddress
            ? {
                shipFrom: {
                  line1: request.originAddress.line1,
                  city: request.originAddress.city,
                  region: request.originAddress.state,
                  country: request.originAddress.country,
                  postalCode: request.originAddress.postalCode,
                },
              }
            : {}),
        },
        lines,
      };

      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/api/v2/transactions/create`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        throw new TaxError('PROVIDER_ERROR', 'Failed to reach Avalara AvaTax API.', err);
      }

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        throw new TaxError(
          'PROVIDER_ERROR',
          `Avalara API returned HTTP ${response.status}: ${bodyText}`
        );
      }

      const data = (await response.json()) as AvalaraTransactionResponse;
      const avaLines = data.lines ?? [];

      const lineItems: LineItemTaxBreakdown[] = request.items.map((item) => {
        const matched = avaLines.find((l) => l.lineNumber === item.id);
        const taxCents = dollarsToCents(matched?.tax);
        return {
          id: item.id,
          subtotalCents: item.subtotalCents,
          discountCents: item.discountCents,
          taxableAmountCents: item.taxableAmountCents,
          taxCents,
          effectiveRate:
            item.taxableAmountCents > 0 ? taxCents / item.taxableAmountCents : 0,
          taxable: item.taxable,
        };
      });

      const shippingLine = avaLines.find((l) => l.lineNumber === '__shipping__');
      const shippingTaxCents = dollarsToCents(shippingLine?.tax);
      const taxCents = dollarsToCents(data.totalTax);
      const netMerchandise = request.subtotalCents - request.discountCents;
      const totalCents = netMerchandise + request.shippingCents + taxCents;
      const taxableBase = request.taxableSubtotalCents + (shippingTaxCents > 0 ? request.shippingCents : 0);

      const jurisdictions: TaxJurisdictionBreakdown[] = (data.summary ?? []).map((s) => ({
        name: s.jurisName,
        type: mapJurisType(s.jurisType),
        rate: s.rate,
        taxCents: dollarsToCents(s.tax),
      }));

      return {
        currency: request.currency,
        subtotalCents: request.subtotalCents,
        discountCents: request.discountCents,
        taxableSubtotalCents: request.taxableSubtotalCents,
        shippingCents: request.shippingCents,
        shippingTaxCents,
        taxCents,
        totalCents,
        effectiveRate: taxableBase > 0 ? taxCents / taxableBase : 0,
        lineItems,
        jurisdictions,
        provider: 'avalara',
      };
    },
  };
}
