"use client";

import { useEffect, useRef, useState } from "react";
import { REQUEST_LABELS, REQUEST_TYPES, type FormSpec, type RequestType } from "@/lib/leadForm";
import { analyticsMeta } from "./meta";

// Pill labels, one per request type.
const REQUEST_SHORT: Record<RequestType, string> = {
  quote: "Quote",
  rep_contact: "Sales Rep",
  spec_help: "Spec Help",
  where_to_buy: "Where to Buy",
  dealer_inquiry: "Become a Dealer",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ChatLine = { role: "user" | "assistant"; content: string };

// Contact form shown inside the chat. Project details are written from the conversation
// (by the assistant, or by /api/summary when the form is opened from a button) and stay editable.
export default function ContactForm({
  spec,
  sent,
  onSent,
  history = [],
}: {
  spec: FormSpec;
  sent: boolean;
  onSent: (name: string, requestType: string) => void;
  history?: ChatLine[];
}) {
  const [requestType, setRequestType] = useState<RequestType>(
    (REQUEST_TYPES as readonly string[]).includes(spec.request_type) ? spec.request_type : "rep_contact",
  );
  const [name, setName] = useState(spec.name ?? "");
  const [company, setCompany] = useState(spec.company ?? "");
  const [email, setEmail] = useState(spec.email ?? "");
  const [phone, setPhone] = useState(spec.phone ?? "");
  const [zip, setZip] = useState(spec.location ?? "");
  const [details, setDetails] = useState(spec.project_details ?? "");
  const [autoFilled, setAutoFilled] = useState(Boolean(spec.project_details));
  const [summarizing, setSummarizing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState("");
  const asked = useRef(false);

  // Opened from a button: ask for a short summary of the chat to start the project details.
  useEffect(() => {
    if (sent || asked.current || spec.project_details || !history.some((m) => m.role === "user")) return;
    asked.current = true;
    setSummarizing(true);
    fetch("/api/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    })
      .then((r) => r.json())
      .then((d: { summary?: string }) => {
        const summary = (d.summary ?? "").trim();
        if (!summary) return;
        setDetails((cur) => (cur.trim() ? `${summary}\n\n${cur.trim()}` : summary));
        setAutoFilled(true);
      })
      .catch(() => {})
      .finally(() => setSummarizing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (sent) {
    return (
      <div className="lead-card sent" role="status">
        <strong>Request sent</strong>
        <span>{REQUEST_LABELS[requestType]} · {name} · {email}</span>
      </div>
    );
  }

  function validate() {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Please enter your name.";
    if (!email.trim()) e.email = "Please enter your email address.";
    else if (!EMAIL_RE.test(email.trim())) e.email = "That email doesn't look right.";
    if (phone.trim() && phone.replace(/\D/g, "").length < 7) e.phone = "That phone number looks too short.";
    setErrors(e);
    return !Object.values(e).some(Boolean);
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (status === "sending" || summarizing || !validate()) return;
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_type: requestType,
          name: name.trim(),
          company: company.trim(),
          email: email.trim(),
          phone: phone.trim(),
          location: zip.trim(),
          project_details: details.trim(),
          // Known from the chat; not asked again.
          products_of_interest: spec.products_of_interest ?? "",
          customer_type: spec.customer_type ?? "",
          website: trap,
          ...analyticsMeta(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.fields) setErrors(data.fields);
        throw new Error(data.error || "Something went wrong. Please try again.");
      }
      onSent(name.trim(), requestType);
    } catch (err) {
      setStatus("error");
      setMessage((err as Error).message);
      return;
    }
    setStatus("idle");
  }

  const field = (setter: (v: string) => void, key?: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setter(e.target.value);
    if (key && errors[key]) setErrors({ ...errors, [key]: "" });
  };
  const err = (k: string) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);
  const optional = <em>optional</em>;

  return (
    <form className="lead-card" onSubmit={submit} noValidate aria-label="Contact Permaloc's sales team">
      <div className="lead-head">
        <div className="lead-title">Contact Permaloc Sales</div>
        <div className="lead-sub">A Permaloc specialist will follow up.</div>
      </div>

      <div className="field">
        <span id="help-with">What Can We Help With?</span>
        <div className="chips" role="group" aria-labelledby="help-with">
          {REQUEST_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className={`chip${t === requestType ? " on" : ""}`}
              aria-pressed={t === requestType}
              onClick={() => setRequestType(t)}
            >
              {REQUEST_SHORT[t]}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Name</span>
        <input value={name} onChange={field(setName, "name")} autoComplete="name" aria-invalid={!!errors.name} />
        {err("name")}
      </label>
      <label className="field">
        <span>Company {optional}</span>
        <input value={company} onChange={field(setCompany)} autoComplete="organization" />
      </label>
      <label className="field">
        <span>Email</span>
        <input type="email" value={email} onChange={field(setEmail, "email")} autoComplete="email" aria-invalid={!!errors.email} />
        {err("email")}
      </label>
      <div className="row">
        <label className="field">
          <span>Phone {optional}</span>
          <input type="tel" value={phone} onChange={field(setPhone, "phone")} autoComplete="tel" aria-invalid={!!errors.phone} />
          {err("phone")}
        </label>
        <label className="field">
          <span>ZIP Code {optional}</span>
          <input value={zip} onChange={field(setZip)} autoComplete="postal-code" />
        </label>
      </div>
      <label className="field">
        <span>Project Details</span>
        <textarea
          value={details}
          onChange={field(setDetails)}
          rows={4}
          readOnly={summarizing}
          aria-busy={summarizing}
          placeholder={summarizing ? "Summarizing your chat…" : "Length of edging, application, timeline…"}
        />
        {autoFilled && !summarizing && <span className="hint">Written from your chat. Edit it or add anything else.</span>}
      </label>

      {/* Hidden from people; bots that fill every field get dropped. */}
      <input className="trap" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} aria-hidden="true" name="website" />
      {message && <p className="form-error" role="alert">{message}</p>}
      <button type="submit" className="send-lead" disabled={status === "sending" || summarizing}>
        {status === "sending" ? "Sending…" : summarizing ? "Summarizing…" : "Send Request"}
      </button>
      <p className="hint center">We only use your details to follow up on this request.</p>
    </form>
  );
}
