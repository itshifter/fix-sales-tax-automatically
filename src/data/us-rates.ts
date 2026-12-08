export interface UsStateTaxRule {
  rate: number;
  shippingTaxable: boolean;
  name: string;
}

/**
 * Baseline US state sales tax rates (state-level) and shipping taxability defaults.
 * Local county/city rates can be layered via `zipRates` or an external tax provider.
 */
export const US_STATE_TAX_RULES: Record<string, UsStateTaxRule> = {
  AL: { rate: 0.04, shippingTaxable: false, name: 'Alabama' },
  AK: { rate: 0, shippingTaxable: false, name: 'Alaska' },
  AZ: { rate: 0.056, shippingTaxable: false, name: 'Arizona' },
  AR: { rate: 0.065, shippingTaxable: true, name: 'Arkansas' },
  CA: { rate: 0.0725, shippingTaxable: false, name: 'California' },
  CO: { rate: 0.029, shippingTaxable: false, name: 'Colorado' },
  CT: { rate: 0.0635, shippingTaxable: true, name: 'Connecticut' },
  DE: { rate: 0, shippingTaxable: false, name: 'Delaware' },
  DC: { rate: 0.06, shippingTaxable: true, name: 'District of Columbia' },
  FL: { rate: 0.06, shippingTaxable: true, name: 'Florida' },
  GA: { rate: 0.04, shippingTaxable: true, name: 'Georgia' },
  HI: { rate: 0.04, shippingTaxable: true, name: 'Hawaii' },
  ID: { rate: 0.06, shippingTaxable: false, name: 'Idaho' },
  IL: { rate: 0.0625, shippingTaxable: false, name: 'Illinois' },
  IN: { rate: 0.07, shippingTaxable: true, name: 'Indiana' },
  IA: { rate: 0.06, shippingTaxable: false, name: 'Iowa' },
  KS: { rate: 0.065, shippingTaxable: true, name: 'Kansas' },
  KY: { rate: 0.06, shippingTaxable: true, name: 'Kentucky' },
  LA: { rate: 0.0445, shippingTaxable: false, name: 'Louisiana' },
  ME: { rate: 0.055, shippingTaxable: false, name: 'Maine' },
  MD: { rate: 0.06, shippingTaxable: false, name: 'Maryland' },
  MA: { rate: 0.0625, shippingTaxable: false, name: 'Massachusetts' },
  MI: { rate: 0.06, shippingTaxable: false, name: 'Michigan' },
  MN: { rate: 0.06875, shippingTaxable: true, name: 'Minnesota' },
  MS: { rate: 0.07, shippingTaxable: true, name: 'Mississippi' },
  MO: { rate: 0.04225, shippingTaxable: false, name: 'Missouri' },
  MT: { rate: 0, shippingTaxable: false, name: 'Montana' },
  NE: { rate: 0.055, shippingTaxable: true, name: 'Nebraska' },
  NV: { rate: 0.0685, shippingTaxable: false, name: 'Nevada' },
  NH: { rate: 0, shippingTaxable: false, name: 'New Hampshire' },
  NJ: { rate: 0.06625, shippingTaxable: true, name: 'New Jersey' },
  NM: { rate: 0.05125, shippingTaxable: true, name: 'New Mexico' },
  NY: { rate: 0.04, shippingTaxable: true, name: 'New York' },
  NC: { rate: 0.0475, shippingTaxable: true, name: 'North Carolina' },
  ND: { rate: 0.05, shippingTaxable: true, name: 'North Dakota' },
  OH: { rate: 0.0575, shippingTaxable: true, name: 'Ohio' },
  OK: { rate: 0.045, shippingTaxable: false, name: 'Oklahoma' },
  OR: { rate: 0, shippingTaxable: false, name: 'Oregon' },
  PA: { rate: 0.06, shippingTaxable: true, name: 'Pennsylvania' },
  RI: { rate: 0.07, shippingTaxable: true, name: 'Rhode Island' },
  SC: { rate: 0.06, shippingTaxable: true, name: 'South Carolina' },
  SD: { rate: 0.042, shippingTaxable: true, name: 'South Dakota' },
  TN: { rate: 0.07, shippingTaxable: true, name: 'Tennessee' },
  TX: { rate: 0.0625, shippingTaxable: true, name: 'Texas' },
  UT: { rate: 0.0485, shippingTaxable: false, name: 'Utah' },
  VT: { rate: 0.06, shippingTaxable: true, name: 'Vermont' },
  VA: { rate: 0.043, shippingTaxable: false, name: 'Virginia' },
  WA: { rate: 0.065, shippingTaxable: true, name: 'Washington' },
  WV: { rate: 0.06, shippingTaxable: true, name: 'West Virginia' },
  WI: { rate: 0.05, shippingTaxable: true, name: 'Wisconsin' },
  WY: { rate: 0.04, shippingTaxable: false, name: 'Wyoming' },
};
