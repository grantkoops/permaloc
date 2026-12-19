// Anonymous ids for the reporting dashboard: one per conversation, one per browser.

export const SESSION_KEY = "permaloc-chat-session";
const VISITOR_KEY = "permaloc-chat-visitor";

function newId() {
  return (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "");
}

function storedId(storage: Storage | undefined, key: string) {
  try {
    let id = storage?.getItem(key);
    if (!id) {
      id = newId();
      storage?.setItem(key, id);
    }
    return id;
  } catch {
    return newId();
  }
}

// Page and traffic source, sent by the bubble script on the host page (public/widget.js).
type HostContext = { pageUrl?: string; attribution?: unknown };
let hostContext: HostContext = {};
let listening = false;

/** Start listening for the host page's context. Call once when the chat mounts. */
export function listenForHostContext() {
  if (listening || typeof window === "undefined" || window.parent === window) return;
  listening = true;
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || !e.data || e.data.type !== "permaloc-chat:context") return;
    const c = e.data.context;
    if (c && typeof c === "object") hostContext = { pageUrl: typeof c.pageUrl === "string" ? c.pageUrl : undefined, attribution: c.attribution };
  });
  window.parent.postMessage({ type: "permaloc-chat:ready" }, "*");
}

export function analyticsMeta() {
  const pageUrl =
    hostContext.pageUrl || new URLSearchParams(location.search).get("ref") || (window.parent === window ? location.href : document.referrer);
  return {
    sessionId: storedId(window.sessionStorage, SESSION_KEY),
    visitorId: storedId(window.localStorage, VISITOR_KEY),
    pageUrl,
    attribution: hostContext.attribution,
  };
}

export type TrackEvent = "first_message" | "product_recommended" | "quantity_estimate" | "dealer_lookup" | "lead_submitted" | "quote_submitted";

/** Tell the host page something happened, so it can push it to dataLayer for Google Tag Manager. No personal details. */
export function track(name: TrackEvent, params: Record<string, string | number | undefined> = {}) {
  if (typeof window === "undefined" || window.parent === window) return;
  const clean: Record<string, string | number> = { conversation_id: storedId(window.sessionStorage, SESSION_KEY) };
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") clean[k] = v;
  window.parent.postMessage({ type: "permaloc-chat:event", name, params: clean }, "*");
}

/** A lead reached sales: always "lead_submitted", plus "quote_submitted" for quote requests. */
export function trackLead(requestType: string | undefined, method: "form" | "chat") {
  track("lead_submitted", { request_type: requestType, method });
  if (requestType === "quote") track("quote_submitted", { method });
}

