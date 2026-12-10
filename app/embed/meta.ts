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

export function analyticsMeta() {
  const pageUrl = new URLSearchParams(location.search).get("ref") || (window.parent === window ? location.href : document.referrer);
  return {
    sessionId: storedId(window.sessionStorage, SESSION_KEY),
    visitorId: storedId(window.localStorage, VISITOR_KEY),
    pageUrl,
  };
}

