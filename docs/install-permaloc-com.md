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

## 4. Performance, privacy and security

- **Small and non-blocking:** the script is about 6 KB and loads with `defer`, so it doesn't slow down the page. The chat itself loads only when a visitor clicks the button.
- **No cookies:** the widget sets no cookies. It uses the browser's session storage, cleared when the tab closes, to remember the open conversation and whether the greeting was shown.
- **Isolated:** the chat runs in its own frame, so it can't affect the site's styles or scripts, and the site can't affect it.
- **Content Security Policy:** if permaloc.com sends a `Content-Security-Policy` header, allow `https://permaloc.vercel.app` in both `script-src` and `frame-src`. If you're not sure, the browser console will show a CSP error after installing.
- **Firewall:** if the site's firewall or CDN filters traffic, nothing needs to be allowed for visitors. The widget loads from permaloc.vercel.app, not from permaloc.com.

## 5. Check it after installing

1. Open a few pages (home, a product page, a phone-width view). The green button appears in the bottom-right on each.
2. Click it. The chat opens and shows a welcome message with suggested questions.
3. Ask "How many 16 ft CleanLine pieces do I need for 100 ft?" You should get an answer with a piece count.
4. Close the chat with the × and confirm the page behaves as normal.
5. On a phone, open the chat and confirm it fills the screen and closes with the ×.

You don't need to submit a test lead; that path has already been tested end to end.

## 6. Removing or pausing it

Delete the `<script>` line (or pause the GTM tag). The button disappears on the next page load. Nothing else is left behind on the site.

## Questions

Contact Grant at Koops Technology.
