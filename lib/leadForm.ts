// Shared between the server (tools, /api/lead) and the chat window's contact form.

export const REQUEST_TYPES = ["quote", "where_to_buy", "spec_help", "dealer_inquiry", "rep_contact", "samples"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const CUSTOMER_TYPES = ["contractor", "landscape_architect", "distributor", "homeowner", "other"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const REQUEST_LABELS: Record<RequestType, string> = {
  quote: "Get a quote",
  samples: "Request samples",
  rep_contact: "Talk to a sales rep",
  spec_help: "Help with specs or a design",
  where_to_buy: "Find where to buy",
  dealer_inquiry: "Become a dealer",
};

export const CUSTOMER_LABELS: Record<CustomerType, string> = {
  contractor: "Contractor / installer",
  landscape_architect: "Landscape architect / specifier",
  distributor: "Distributor / dealer",
  homeowner: "Homeowner",
  other: "Other",
};

/** What the chat window needs to show a contact form, pre-filled with what the assistant already knows. */
export type FormSpec = {
  request_type: RequestType;
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  customer_type?: CustomerType;
  location?: string;
  products_of_interest?: string;
  project_details?: string;
};

/** A next step shown as a button under the assistant's reply. */
export type CtaAction = { label: string; form?: RequestType; ask?: string };

const PRODUCT_NAMES = [
  "CleanLine XL", "CleanLine", "ProLine", "ProSlide LT", "ProSlide", "PermaStrip", "StructurEdge",
  "BrickBlock", "AsphaltEdge", "AthletEdge", "GeoEdge", "ResinStop",
];

/** Product lines named in free text, longest names first ("CleanLine XL" before "CleanLine"). */
export function productsMentioned(text: string): string[] {
  const found: string[] = [];
  let rest = text;
  for (const p of PRODUCT_NAMES) {
    const re = new RegExp(`\\b${p.replace(/ /g, "\\s+")}\\b`, "gi");
    if (re.test(rest)) {
      found.push(p);
      rest = rest.replace(re, " ");
    }
  }
  return found;
}
