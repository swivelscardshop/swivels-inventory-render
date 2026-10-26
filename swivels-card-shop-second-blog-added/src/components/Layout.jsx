import React, { useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";

const seo = {
  "/": [
    "Sell Pokémon Bulk | Swivels Card Shop",
    "Turn English Near Mint Pokémon bulk into cash with a fast estimate and verified PayPal payout from Swivels Card Shop.",
  ],
  "/sell-bulk": [
    "Sell Your Pokémon Bulk | Swivels Card Shop",
    "Calculate your Pokémon bulk payout and submit English Near Mint cards to Swivels Card Shop.",
  ],
  "/track": [
    "Track Your Bulk Submission | Swivels Card Shop",
    "Check the current status of your Swivels Card Shop Pokémon bulk submission.",
  ],
  "/how-to-ship": [
    "How to Ship Pokémon Bulk | Swivels Card Shop",
    "Follow the Swivels Card Shop packing and USPS shipping guide for Pokémon bulk cards.",
  ],
  "/faq": [
    "Pokémon Bulk FAQ | Swivels Card Shop",
    "Answers about eligible Pokémon bulk cards, condition requirements, shipping, verification, and payment.",
  ],
  "/blog": [
    "Pokémon Card Business Blog | Swivels Card Shop",
    "Behind-the-scenes articles about Pokémon bulk, eBay selling, card inventory, equipment, and Swivels Card Shop.",
  ],
  "/blog/how-i-started-a-pokemon-card-business": [
    "How I Started a Pokémon Card Business From Home | Swivels Card Shop",
    "How Swivels Card Shop grew from Pokémon bulk lots into an efficient home-based eBay singles business.",
  ],
  "/terms": [
    "Terms and Conditions | Swivels Card Shop",
    "Terms and conditions for using Swivels Card Shop.",
  ],
  "/privacy": [
    "Privacy Policy | Swivels Card Shop",
    "Privacy policy for Swivels Card Shop.",
  ],
  "/bulk-terms": [
    "Pokémon Bulk Submission Terms | Swivels Card Shop",
    "Conditions and requirements for submitting Pokémon bulk cards to Swivels Card Shop.",
  ],
  "/shipping": [
    "Shipping Policy | Swivels Card Shop",
    "Shipping policy for Pokémon bulk submissions to Swivels Card Shop.",
  ],
};
function Seo() {
  const { pathname } = useLocation();
  useEffect(() => {
    const [title, description] = seo[pathname] || [
      "Swivels Card Shop",
      "Sell English Near Mint Pokémon bulk to Swivels Card Shop.",
    ];
    const canonical = `https://www.swivelscardshop.com${pathname === "/" ? "/" : pathname}`;
    document.title = title;
    const setMeta = (selector, attributes) => {
      let node = document.head.querySelector(selector);
      if (!node) {
        node = document.createElement("meta");
        document.head.appendChild(node);
      }
      Object.entries(attributes).forEach(([key, value]) =>
        node.setAttribute(key, value),
      );
    };
    setMeta('meta[name="description"]', {
      name: "description",
      content: description,
    });
    setMeta('meta[property="og:title"]', {
      property: "og:title",
      content: title,
    });
    setMeta('meta[property="og:description"]', {
      property: "og:description",
      content: description,
    });
    setMeta('meta[property="og:url"]', {
      property: "og:url",
      content: canonical,
    });
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.setAttribute("rel", "canonical");
      document.head.appendChild(link);
    }
    link.setAttribute("href", canonical);
  }, [pathname]);
  return null;
}
const EbayIcon = () => (
  <svg viewBox="0 0 40 24" aria-hidden="true">
    <text
      x="20"
      y="16"
      textAnchor="middle"
      fontSize="12"
      fontWeight="800"
      fontFamily="Arial,sans-serif"
    >
      <tspan fill="#e53238">e</tspan>
      <tspan fill="#0064d2">B</tspan>
      <tspan fill="#f5af02">a</tspan>
      <tspan fill="#86b817">y</tspan>
    </text>
  </svg>
);
const YoutubeIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z"
    />
  </svg>
);
const InstagramIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M7.2 2h9.6A5.2 5.2 0 0 1 22 7.2v9.6a5.2 5.2 0 0 1-5.2 5.2H7.2A5.2 5.2 0 0 1 2 16.8V7.2A5.2 5.2 0 0 1 7.2 2Zm0 1.8a3.4 3.4 0 0 0-3.4 3.4v9.6a3.4 3.4 0 0 0 3.4 3.4h9.6a3.4 3.4 0 0 0 3.4-3.4V7.2a3.4 3.4 0 0 0-3.4-3.4H7.2Zm10.1 1.4a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4ZM12 6.9a5.1 5.1 0 1 1 0 10.2 5.1 5.1 0 0 1 0-10.2Zm0 1.8a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z"
    />
  </svg>
);
const TiktokIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M14.4 2h3a5.5 5.5 0 0 0 4.1 4.2v3a8.5 8.5 0 0 1-4.1-1.1v7.2A6.7 6.7 0 1 1 11.6 8.7v3.1a3.7 3.7 0 1 0 2.8 3.5V2Z"
    />
  </svg>
);
const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.77l-.44 2.89h-2.33v6.99A10 10 0 0 0 22 12Z"
    />
  </svg>
);
const socials = [
  {
    label: "eBay Store",
    href: "https://www.ebay.com/str/swivelscardshop",
    icon: <EbayIcon />,
  },
  {
    label: "YouTube",
    href: "https://www.youtube.com/@swivelscardshop",
    icon: <YoutubeIcon />,
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/swivelscardshop/",
    icon: <InstagramIcon />,
  },
  {
    label: "TikTok",
    href: "https://www.tiktok.com/@swivelscardshop",
    icon: <TiktokIcon />,
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com/SwivelsCardShop/",
    icon: <FacebookIcon />,
  },
];
export default function Layout({ children }) {
  return (
    <>
      <Seo />
      <header className="v2header">
        <div className="nav v2nav">
          <NavLink to="/" className="brand v2brand">
            <img src="/swivels-logo.png" alt="Swivels Card Shop" />
            <span>Swivels Card Shop</span>
          </NavLink>
          <nav aria-label="Main navigation">
            <NavLink end to="/">
              Home
            </NavLink>
            <NavLink to="/sell-bulk">Sell Bulk</NavLink>
            <NavLink to="/track">Track Submission</NavLink>
            <NavLink to="/how-to-ship">How to Ship</NavLink>
            <NavLink to="/faq">FAQ</NavLink>
            <NavLink to="/blog">Blog</NavLink>
            <NavLink className="v2navcta" to="/sell-bulk">
              Submit Bulk →
            </NavLink>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="v2footer">
        <div className="v2footerbrand">
          <div>
            <strong>Swivels Card Shop</strong>
            <p>Pokémon bulk buying, made simple.</p>
          </div>
        </div>
        <div
          className="socialIconRow"
          aria-label="Swivels Card Shop social media"
        >
          {socials.map((s) =>
            s.href ? (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noreferrer"
                className="socialIcon"
                aria-label={s.label}
              >
                {s.icon}
              </a>
            ) : (
              <span
                key={s.label}
                className="socialIcon socialIconPending"
                title={`${s.label} profile link not configured`}
                aria-label={`${s.label} link not configured`}
              >
                {s.icon}
              </span>
            ),
          )}
        </div>
        <div className="footlinks">
          <NavLink to="/blog">Blog</NavLink>
          <NavLink to="/terms">Terms</NavLink>
          <NavLink to="/privacy">Privacy</NavLink>
          <NavLink to="/bulk-terms">Bulk Terms</NavLink>
          <NavLink to="/how-to-ship">How to Ship</NavLink>
          <NavLink to="/shipping">Shipping Policy</NavLink>
        </div>
        <small>
          © {new Date().getFullYear()} Swivels Card Shop. Pokémon and related
          marks belong to their respective owners. Not affiliated with or
          endorsed by The Pokémon Company.
        </small>
      </footer>
    </>
  );
}
