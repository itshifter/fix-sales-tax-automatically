export type RoundingMode = 'half-up' | 'half-even' | 'floor' | 'ceil';

export type TaxErrorCode =
  | 'INVALID_ADDRESS'
  | 'INVALID_AMOUNT'
  | 'INVALID_ITEM'
  | 'PROVIDER_ERROR'
  | 'CONFIG_ERROR';

export class TaxError extends Error {
  readonly code: TaxErrorCode;
  readonly cause?: unknown;

  constructor(code: TaxErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'TaxError';
    this.code = code;
    this.cause = cause;
  }
}

export interface TaxAddress {
  country: string;
  state?: string;
  city?: string;
  postalCode?: string;
  line1?: string;
}

export interface CartLineItem {
  id: string;
  quantity: number;
  unitPriceCents: number;
  discountCents?: number;
  taxable?: boolean;
  taxCode?: string;
  description?: string;
}

export interface TaxCalculationRequest {
  items: CartLineItem[];
  shippingAddress: TaxAddress;
  originAddress?: TaxAddress;
  shippingCents?: number;
  orderDiscountCents?: number;
  currency?: string;
  customerTaxExempt?: boolean;
  exemptionCertificateId?: string;
  metadata?: Record<string, string>;
}

export interface NormalizedLineItem {
  id: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
  lineDiscountCents: number;
  allocatedOrderDiscountCents: number;
  discountCents: number;
  taxableAmountCents: number;
  taxable: boolean;
  taxCode?: string;
  description?: string;
}

export interface NormalizedTaxRequest {
  items: NormalizedLineItem[];
  shippingAddress: TaxAddress;
  originAddress?: TaxAddress;
  shippingCents: number;
  orderDiscountCents: number;
  subtotalCents: number;
  discountCents: number;
  taxableSubtotalCents: number;
  currency: string;
  customerTaxExempt: boolean;
  exemptionCertificateId?: string;
  metadata?: Record<string, string>;
}

export interface LineItemTaxBreakdown {
  id: string;
  subtotalCents: number;
  discountCents: number;
  taxableAmountCents: number;
  taxCents: number;
  effectiveRate: number;
  taxable: boolean;
}

export interface TaxJurisdictionBreakdown {
  name: string;
  type: 'country' | 'state' | 'county' | 'city' | 'special';
  rate: number;
  taxCents: number;
}

export type TaxExemptReason =
  | 'customer_exempt'
  | 'no_nexus'
  | 'zero_rate_jurisdiction'
  | 'all_items_exempt';

export interface TaxCalculationResult {
  currency: string;
  subtotalCents: number;
  discountCents: number;
  taxableSubtotalCents: number;
  shippingCents: number;
  shippingTaxCents: number;
  taxCents: number;
  totalCents: number;
  effectiveRate: number;
  lineItems: LineItemTaxBreakdown[];
  jurisdictions: TaxJurisdictionBreakdown[];
  provider: string;
  exemptReason?: TaxExemptReason;
  cached?: boolean;
}

export interface TaxProvider {
  readonly name: string;
  calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult>;
}
