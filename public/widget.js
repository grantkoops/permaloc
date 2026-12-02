/* Permaloc chat bubble. Usage:
 * <script src="https://permaloc.vercel.app/widget.js" defer></script>
 * Optional: data-color, data-position="left", data-teaser="..."
 */
(function () {
  if (window.__permalocChat) return;
  window.__permalocChat = true;

  var script =
    document.currentScript ||
    document.querySelector('script[src*="widget.js"]');
  var origin = new URL(script.src, location.href).origin;
  var color = script.getAttribute("data-color") || "#1f5130";
  var side = script.getAttribute("data-position") === "left" ? "left" : "right";
  var teaserText = script.getAttribute("data-teaser");

  var css =
    "#plc-btn{position:fixed;bottom:20px;" + side + ":20px;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;" +
    "background:" + color + ";color:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);z-index:2147483000;display:flex;align-items:center;justify-content:center;transition:transform .15s}" +
    "#plc-btn:hover{transform:scale(1.06)}#plc-btn svg{width:36px;height:36px}" +
    "#plc-frame{position:fixed;bottom:92px;" + side + ":20px;width:390px;height:620px;max-height:calc(100vh - 112px);border:0;border-radius:16px;" +
    "box-shadow:0 12px 48px rgba(0,0,0,.28);z-index:2147483000;background:#fff;opacity:0;transform:translateY(12px);pointer-events:none;transition:opacity .18s,transform .18s}" +
    "#plc-frame.open{opacity:1;transform:none;pointer-events:auto}" +
    "#plc-teaser{position:fixed;bottom:34px;" + side + ":92px;max-width:240px;background:#fff;color:#222;font:14px/1.35 system-ui,sans-serif;padding:10px 14px;border-radius:12px;" +
    "box-shadow:0 4px 18px rgba(0,0,0,.18);z-index:2147483000;cursor:pointer}" +
    "@media (max-width:480px){#plc-frame{inset:0;width:100%;height:100%;max-height:none;border-radius:0;bottom:0;" + side + ":0}#plc-frame.open~#plc-btn{display:none}}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  var frame = document.createElement("iframe");
  frame.id = "plc-frame";
  frame.title = "Permaloc chat assistant";
  frame.setAttribute("aria-hidden", "true");
  var loaded = false;

  // Permaloc leaf (from the permaloc.com logo)
  var chatIcon =
    '<svg viewBox="-12 0 48 48" aria-hidden="true"><path fill="#fff" d="M23.963 24.0614C23.963 24.7243 23.963 25.3209 23.8304 25.9837C23.2007 29.298 21.6099 32.1151 19.5219 34.3687C17.5002 36.523 15.1802 38.7104 12.4625 39.6053C13.3574 38.4121 13.2911 37.5173 14.0202 36.5893C14.5174 35.9264 15.4785 35.4956 16.1082 34.899C18.4945 32.6785 21.2122 29.6294 21.6099 25.3209C22.3059 17.8969 17.8316 12.5279 17.9311 5.23651C17.9642 4.01024 18.3288 0.331425 19.6213 0H19.8865C17.3345 8.35191 22.7699 15.2787 23.7973 22.4375C23.963 23.2992 23.963 23.8626 23.963 24.0614ZM17.4008 1.45827C13.7882 4.01024 9.74486 6.99306 6.39747 10.7713C3.28208 14.3176 -0.0653163 18.8249 0.000968677 24.6911C0.0341112 27.7071 1.22724 30.2591 2.35409 32.5791C3.48093 34.8659 4.77349 37.0864 6.66261 38.4784C7.1266 37.9813 7.49117 37.4179 7.95516 36.9207C5.63519 33.4076 2.81808 30.3916 2.45351 25.2546C2.0558 19.7529 4.9392 14.8478 7.69003 11.2022C10.1757 7.92105 13.3242 5.0708 16.3402 2.68454C16.7711 2.28683 17.4339 1.78969 17.4008 1.45827ZM14.9151 7.75534C13.5231 8.05362 12.8934 10.009 12.4294 11.6993C10.8386 17.5987 13.1254 24.2272 12.562 30.1928C12.2637 33.1425 11.0374 35.6613 9.67857 37.2853C9.14829 37.915 8.38602 38.2796 7.98831 38.9756C7.65688 39.5058 7.5906 40.1687 7.32546 40.6658C6.56318 42.1572 5.56891 43.7149 4.30949 44.7423C3.6135 45.3058 1.79066 45.8029 1.82381 46.6978C1.89009 47.7915 4.24321 48.2223 5.37005 47.8909C6.09919 47.6589 6.82832 46.6978 7.32546 46.068C9.04887 43.7481 10.2089 40.7652 11.3688 38.5778C12.0317 37.3516 13.026 36.4567 13.5894 35.1642C16.2076 29.1322 12.7277 20.5483 13.1917 14.0524C13.3574 11.7324 14.0534 9.84331 15.1471 7.75534H14.9151Z"/></svg>';
  var closeIcon =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  var btn = document.createElement("button");
  btn.id = "plc-btn";
  btn.setAttribute("aria-label", "Open chat");
  btn.innerHTML = chatIcon;

  var teaser = null;
  function hideTeaser() {
    if (teaser) teaser.remove();
    teaser = null;
    try { sessionStorage.setItem("plc-teaser-seen", "1"); } catch (e) {}
  }

  function setOpen(open) {
    if (open && !loaded) {
      // Tell the chat which page it was opened on (origin + path only) for the reporting dashboard.
      frame.src = origin + "/embed?ref=" + encodeURIComponent(location.origin + location.pathname);
      loaded = true;
    }
    frame.classList.toggle("open", open);
    frame.setAttribute("aria-hidden", open ? "false" : "true");
    btn.innerHTML = open ? closeIcon : chatIcon;
    btn.setAttribute("aria-label", open ? "Close chat" : "Open chat");
    if (open) hideTeaser();
  }

  btn.addEventListener("click", function () {
    setOpen(!frame.classList.contains("open"));
  });
  window.addEventListener("message", function (e) {
    if (e.origin === origin && e.data && e.data.type === "permaloc-chat:close") setOpen(false);
  });

  document.body.appendChild(frame);
  document.body.appendChild(btn);

  var seen = false;
  try { seen = sessionStorage.getItem("plc-teaser-seen") === "1"; } catch (e) {}
  if (teaserText && !seen) {
    setTimeout(function () {
      if (frame.classList.contains("open")) return;
      teaser = document.createElement("div");
      teaser.id = "plc-teaser";
      teaser.textContent = teaserText;
      teaser.addEventListener("click", function () { setOpen(true); });
      document.body.appendChild(teaser);
    }, 4000);
  }
})();
