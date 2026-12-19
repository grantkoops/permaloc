# Installing the Permaloc Assistant on permaloc.com

The Permaloc Assistant is a chat bubble that answers product, installation and quantity questions and sends sales leads to info@permaloc.com. Adding it to the site takes **one line of code**. Nothing else on the site needs to change.

## 1. Add this line

Paste this just before the closing `</body>` tag, **on every page**: in the site-wide footer template, or as a tag in Google Tag Manager.

```html
<script src="https://permaloc.vercel.app/widget.js" data-teaser="Questions about edging? Ask me!" defer></script>
```

**WordPress:** use a header/footer plugin (e.g. WPCode → "Footer"), or add it to the theme's `footer.php` just before `</body>`.
**Google Tag Manager:** create a **Custom HTML** tag with the line above, trigger **All Pages**, then publish the container.

## 2. What visitors will see

- A round green button with the Permaloc leaf in the bottom-right corner of every page.
- After 4 seconds, a small bubble saying "Questions about edging? Ask me!" It shows once per visit and disappears when clicked or when the chat opens.
- Clicking the button opens the chat panel (390 × 620 px). On phones (480 px wide or less) the chat opens full screen.

## 3. Optional settings

Add these to the same `<script>` tag if needed:

| Attribute | What it does | Example |
|---|---|---|
| `data-position="left"` | Puts the button in the bottom-left corner. Use it if a cookie banner, "back to top" button or another widget is already in the bottom-right. | `data-position="left"` |
| `data-color` | Button color (default Permaloc green `#1f5130`). | `data-color="#1f5130"` |
| `data-teaser` | The greeting bubble text. Remove the attribute to turn the bubble off. | `data-teaser="Need help choosing edging?"` |
| `data-attribution="off"` | Turns off traffic-source tracking: no cookie is set and no source is recorded. See section 5. | `data-attribution="off"` |

## 4. Performance, privacy and security

- **Small and non-blocking:** the script is about 10 KB and loads with `defer`, so it doesn't slow down the page. The chat itself loads only when a visitor clicks the button.
- **One first-party cookie:** `plc_attr`, set on permaloc.com for 90 days, remembers where the visitor came from (campaign tags, ad click ID, referring site, landing page). It holds no personal details. See section 5 to turn it off or tie it to consent. The widget also uses the browser's session storage, cleared when the tab closes, to remember the open conversation and whether the greeting was shown.
- **Isolated:** the chat runs in its own frame, so it can't affect the site's styles or scripts, and the site can't affect it.
- **Content Security Policy:** if permaloc.com sends a `Content-Security-Policy` header, allow `https://permaloc.vercel.app` in both `script-src` and `frame-src`. If you're not sure, the browser console will show a CSP error after installing.
- **Firewall:** if the site's firewall or CDN filters traffic, nothing needs to be allowed for visitors. The widget loads from permaloc.vercel.app, not from permaloc.com.

## 5. Tracking: traffic source and Google Tag Manager events

**Traffic source (for the chat reports).** On every page, the script notes how the visitor arrived and keeps the first and the most recent source in the `plc_attr` cookie:

- UTM tags: `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`
- Ad click IDs: `gclid`, `gbraid`, `wbraid`, `fbclid`
- The referring site and the landing page (address only, no query string)

When a visitor uses the chat, these go into the chat report along with the page they were on and the GA4 client ID (read from the site's `_ga` cookie, if present). Lead emails to sales show the source too.

**Cookie consent.** If the site has a consent banner, treat `plc_attr` as an analytics/marketing cookie. To keep it off until consent, load the script with `data-attribution="off"` for visitors who haven't consented, or load the script only after consent. With it off, the chat works the same; only the source is missing from reports.

**Events for Google Tag Manager.** The script pushes these into `window.dataLayer`. Create a **Custom Event** trigger in GTM for each one you want:

| `event` name | Fires when | Extra fields |
|---|---|---|
| `permaloc_chat_open` | The visitor opens the chat (once per page) | `page_path` |
| `permaloc_chat_first_message` | They send their first message of a conversation | `conversation_id` |
| `permaloc_chat_product_recommended` | The product guide recommends a product | `product`, `conversation_id` |
| `permaloc_chat_quantity_estimate` | A piece and stake count is calculated | `product`, `linear_feet`, `conversation_id` |
| `permaloc_chat_dealer_lookup` | A sales rep or dealer lookup runs | `region` (state or province), `conversation_id` |
| `permaloc_chat_lead_submitted` | Any request is sent to sales | `request_type` (`quote`, `where_to_buy`, `spec_help`, `dealer_inquiry`, `rep_contact`), `method` (`form` or `chat`), `conversation_id` |
| `permaloc_chat_quote_submitted` | A **quote** request is sent to sales (fires together with `lead_submitted`) | `method`, `conversation_id` |

- Use `permaloc_chat_quote_submitted` as the GA4 **key event** and as the conversion for Google Ads and Meta.
- No names, emails or phone numbers are ever put in `dataLayer`.
- `conversation_id` matches the session ID in the chat report, so a GA4 event can be traced to its conversation.
- If the page has no `dataLayer` yet, the script creates one, so it works whether GTM loads before or after it.

## 6. Check it after installing

1. Open a few pages (home, a product page, a phone-width view). The green button appears in the bottom-right on each.
2. Click it. The chat opens and shows a welcome message with suggested questions.
3. Ask "How many 16 ft CleanLine pieces do I need for 100 ft?" You should get an answer with a piece count.
4. Close the chat with the × and confirm the page behaves as normal.
5. On a phone, open the chat and confirm it fills the screen and closes with the ×.
6. Optional, for tracking: open a page with `?utm_source=test&utm_medium=test&utm_campaign=install-check`, open the chat, and type `dataLayer` in the browser console. You should see a `permaloc_chat_open` event.

You don't need to submit a test lead; that path has already been tested end to end.

## 7. Removing or pausing it

Delete the `<script>` line (or pause the GTM tag). The button disappears on the next page load. Nothing else is left behind on the site.

## Questions

Contact Grant at Koops Technology.
