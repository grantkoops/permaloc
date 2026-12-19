import { CUSTOMER_LABELS } from "./leadForm";

// The notification email sales gets for each lead. Table layout and inline styles only,
// so it renders the same in Outlook, Gmail and phone mail apps.

type Lead = Record<string, unknown>;

const REQUEST_EMAIL_LABELS: Record<string, string> = {
  quote: "Quote request",
  samples: "Sample request",
  rep_contact: "Sales rep contact",
  spec_help: "Spec or design help",
  where_to_buy: "Where to buy",
  dealer_inquiry: "Dealer inquiry",
  other: "General inquiry",
};
export const requestLabel = (v: unknown) => REQUEST_EMAIL_LABELS[String(v)] ?? String(v ?? "").replace(/_/g, " ");

const customerLabel = (v: unknown) =>
  (CUSTOMER_LABELS as Record<string, string>)[String(v)] ?? String(v).replace(/_/g, " ");

const when = (v: unknown) =>
  new Date(String(v)).toLocaleString("en-US", { timeZone: "America/Detroit", dateStyle: "medium", timeStyle: "short" }) + " ET";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function leadEmailSubject(lead: Lead) {
  const who = [str(lead.name), str(lead.company)].filter(Boolean).join(", ");
  return `New lead: ${requestLabel(lead.request_type)} – ${who}`;
}

const C = {
  green: "#1f5130",
  greenDark: "#163b23",
  tint: "#eef6f0",
  ink: "#1d2320",
  muted: "#66706a",
  line: "#e3e7e4",
  bg: "#f3f5f3",
  font: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
};

function button(href: string, label: string, primary: boolean) {
  const bg = primary ? C.green : "#ffffff";
  const fg = primary ? "#ffffff" : C.green;
  return `<td style="padding:0 8px 8px 0"><a href="${esc(href)}" style="display:inline-block;background:${bg};color:${fg};border:1px solid ${C.green};border-radius:999px;padding:10px 18px;font-family:${C.font};font-size:14px;font-weight:600;text-decoration:none;white-space:nowrap">${label}</a></td>`;
}

function detailRow(label: string, valueHtml: string) {
  return `<tr>
<td style="padding:8px 16px 8px 0;font-family:${C.font};font-size:13px;color:${C.muted};vertical-align:top;white-space:nowrap;width:96px">${label}</td>
<td style="padding:8px 0;font-family:${C.font};font-size:15px;color:${C.ink};vertical-align:top">${valueHtml}</td>
</tr>`;
}

export function leadEmailHtml(lead: Lead, sessionUrl: string | null) {
  const name = str(lead.name);
  const first = name.split(/\s+/)[0] || "the visitor";
  const company = str(lead.company);
  const email = str(lead.email);
  const phone = str(lead.phone);
  const location = str(lead.location);
  const source = str(lead.traffic_source);
  const firstSource = str(lead.first_traffic_source);
  const landing = str(lead.landing_page);
  const products = str(lead.products_of_interest);
  const details = str(lead.project_details);
  const request = requestLabel(lead.request_type);
  const visitor = lead.customer_type ? customerLabel(lead.customer_type) : "";
  const submitted = lead.submitted_at ? when(lead.submitted_at) : "";

  const preheader = [`${name}${company ? ` from ${company}` : ""}`, request, location].filter(Boolean).join(" · ");
  const subline = [company, visitor].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");

  const actions = [
    email && button(`mailto:${email}?subject=${encodeURIComponent("Your Permaloc request")}`, `Reply to ${esc(first)}`, true),
    phone && button(`tel:${phone.replace(/[^\d+]/g, "")}`, `Call ${esc(phone)}`, false),
  ]
    .filter(Boolean)
    .join("");

  const rows = [
    email && detailRow("Email", `<a href="mailto:${esc(email)}" style="color:${C.green};text-decoration:none">${esc(email)}</a>`),
    phone && detailRow("Phone", `<a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}" style="color:${C.green};text-decoration:none">${esc(phone)}</a>`),
    location && detailRow("Location", esc(location)),
    source && detailRow("Source", esc(source) + (firstSource && firstSource !== source ? `<div style="font-size:13px;color:${C.muted};margin-top:2px">First visit: ${esc(firstSource)}</div>` : "") + (landing ? `<div style="font-size:13px;color:${C.muted};margin-top:2px">Landing page: ${esc(landing.replace(/^https?:\/\//, ""))}</div>` : "")),
  ]
    .filter(Boolean)
    .join("");

  const productTags = products
    ? products
        .split(/\s*[,;]\s*/)
        .filter(Boolean)
        .map(
          (p) =>
            `<span style="display:inline-block;margin:0 6px 6px 0;padding:4px 10px;border-radius:999px;background:${C.tint};color:${C.greenDark};font-family:${C.font};font-size:13px;font-weight:600">${esc(p)}</span>`,
        )
        .join("")
    : "";

  const section = (title: string, body: string) => `<tr><td style="padding:0 28px 22px">
<div style="font-family:${C.font};font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${C.muted};margin:0 0 8px">${title}</div>
${body}
</td></tr>`;

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(request)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${C.line}">

<tr><td style="background:${C.green};padding:22px 28px">
<div style="font-family:${C.font};font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#bfe3cb">Permaloc website assistant</div>
<div style="font-family:${C.font};font-size:22px;font-weight:700;color:#ffffff;margin:6px 0 0">New lead: ${esc(request)}</div>
${submitted ? `<div style="font-family:${C.font};font-size:13px;color:#d6ecdd;margin:4px 0 0">${esc(submitted)}</div>` : ""}
</td></tr>

<tr><td style="padding:24px 28px 8px">
<div style="font-family:${C.font};font-size:20px;font-weight:700;color:${C.ink}">${esc(name)}</div>
${subline ? `<div style="font-family:${C.font};font-size:14px;color:${C.muted};margin:2px 0 0">${subline}</div>` : ""}
</td></tr>

${actions ? `<tr><td style="padding:12px 20px 14px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${actions}</tr></table></td></tr>` : ""}

${details ? section("Project details", `<div style="background:${C.tint};border-left:4px solid ${C.green};border-radius:8px;padding:14px 16px;font-family:${C.font};font-size:15px;line-height:1.55;color:${C.ink}">${esc(details).replace(/\n/g, "<br>")}</div>`) : ""}

${productTags ? section("Products", productTags) : ""}

${rows ? section("Contact &amp; source", `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-top:1px solid ${C.line}">${rows}</table>`) : ""}

${sessionUrl ? `<tr><td style="padding:0 28px 26px"><a href="${esc(sessionUrl)}" style="font-family:${C.font};font-size:14px;font-weight:600;color:${C.green};text-decoration:none">View the full conversation &rarr;</a></td></tr>` : ""}

<tr><td style="padding:16px 28px;background:#fafbfa;border-top:1px solid ${C.line};font-family:${C.font};font-size:12px;line-height:1.5;color:${C.muted}">
Hit reply to answer ${esc(first)} directly. Sent by the assistant on permaloc.com.
</td></tr>

</table>
</td></tr>
</table>
</body></html>`;
}

export function leadEmailText(lead: Lead, sessionUrl: string | null) {
  const pairs: [string, string][] = [
    ["Email", str(lead.email)],
    ["Phone", str(lead.phone)],
    ["Location", str(lead.location)],
    ["Products", str(lead.products_of_interest)],
    ["Source", str(lead.traffic_source)],
    ["First visit", str(lead.first_traffic_source) !== str(lead.traffic_source) ? str(lead.first_traffic_source) : ""],
    ["Landing page", str(lead.landing_page)],
  ];
  const blocks = [
    [`NEW LEAD: ${requestLabel(lead.request_type).toUpperCase()}`, lead.submitted_at ? when(lead.submitted_at) : ""],
    [str(lead.name), [str(lead.company), lead.customer_type ? customerLabel(lead.customer_type) : ""].filter(Boolean).join(" · ")],
    pairs.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
    str(lead.project_details) ? ["Project details:", str(lead.project_details)] : [],
    sessionUrl ? [`Full conversation: ${sessionUrl}`] : [],
    ["Hit reply to answer them directly."],
  ];
  return blocks
    .map((b) => b.filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n\n");
}
