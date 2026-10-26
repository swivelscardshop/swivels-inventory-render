# AdSense: blog-only configuration

Publisher ID: `ca-pub-9707191279719361`

- Site ownership verification uses the `google-adsense-account` meta tag in `index.html`.
- The AdSense script is added only while the visitor is on `/blog` or `/blog/...`.
- There are no ad units enabled in this build. Site approval is required first.
- **In Google AdSense, disable Auto ads for swivelscardshop.com.** This is necessary because Auto ads can insert placements outside the desired pages.
- For strict page-only ads after approval, use manual ad units rendered exclusively on blog routes, with Auto ads off.
- React client-side navigation means an already-loaded third-party script cannot be fully unloaded; do not rely on script removal alone as a sitewide ad restriction.
