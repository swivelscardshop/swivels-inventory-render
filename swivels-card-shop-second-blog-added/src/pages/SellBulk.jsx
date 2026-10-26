import React, { useState } from "react";
import { estimate, money, rates, supabase } from "../lib";
import { Link } from "react-router-dom";
const labels = {
  common: "Common / Uncommon",
  holo: "Holo / Reverse Holo",
  vex: "V / EX",
  energy: "Energy / Code Cards",
};
const empty = { common: "", holo: "", vex: "", energy: "" };
const formatQuantity = (value) =>
  value
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, 7)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const quantityNumber = (value) => Number(String(value || "").replace(/,/g, ""));
export default function SellBulk() {
  const [q, setQ] = useState(empty),
    [f, setF] = useState({ name: "", paypal_email: "", notes: "" }),
    [agreed, setAgreed] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [receipt, setReceipt] = useState(null);
  const total = estimate(q);
  const counts = Object.keys(labels).map((k) => [k, quantityNumber(q[k])]);
  const valid =
    counts.every(
      ([, v]) => Number.isSafeInteger(v) && v >= 0 && v <= 1000000,
    ) && counts.some(([, v]) => v > 0);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!valid) {
      setMsg(
        "Enter at least one card. Quantities must be whole numbers from 0 to 1,000,000.",
      );
      return;
    }
    if (!agreed) {
      setMsg("Please agree to the submission terms.");
      return;
    }
    if (!supabase) {
      setMsg("Connect Supabase before accepting submissions.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const { data, error } = await supabase.rpc("create_bulk_submission", {
        p_name: f.name.trim(),
        p_email: f.paypal_email.trim().toLowerCase(),
        p_paypal_email: f.paypal_email.trim().toLowerCase(),
        p_notes: f.notes.trim(),
        p_common: quantityNumber(q.common),
        p_holo: quantityNumber(q.holo),
        p_vex: quantityNumber(q.vex),
        p_energy: quantityNumber(q.energy),
      });
      if (error) throw error;
      setReceipt({
        id: data,
        name: f.name,
        email: f.paypal_email,
        notes: f.notes,
        counts: Object.fromEntries(counts),
        total,
      });
      window.scrollTo?.({ top: 0, behavior: "smooth" });
    } catch (err) {
      setMsg(`Submission failed: ${err.message || "Please try again."}`);
    } finally {
      setBusy(false);
    }
  }
  if (receipt)
    return (
      <section className="section v2receipt">
        <div className="v2success">✓ Submission received</div>
        <h1>You're all set!</h1>
        <p>Save this submission ID and place it inside your shipment.</p>
        <div className="v2id">{receipt.id}</div>
        <div className="v2receiptbuttons">
          <button className="btn" onClick={() => window.print()}>
            Print packing slip
          </button>
          <button
            type="button"
            className="v2outline"
            onClick={() => navigator.clipboard?.writeText(receipt.id)}
          >
            Copy ID
          </button>
          <Link className="v2outline" to="/track">
            Track status
          </Link>
        </div>
        <div className="v2receiptpaper">
          <h2>Swivels Card Shop — Packing Slip</h2>
          <p>
            <b>Submission ID:</b> {receipt.id}
          </p>
          <p>
            <b>Customer:</b> {receipt.name}
          </p>
          <p>
            <b>PayPal Email:</b> {receipt.email}
          </p>
          {Object.entries(receipt.counts).map(([k, v]) => (
            <p key={k}>
              {labels[k]}: <b>{v.toLocaleString()}</b>
            </p>
          ))}
          <p>
            <b>Estimated payout: {money(receipt.total)}</b>
          </p>
          <p>
            Final payout is determined after verification. Pack tightly, tape
            all box edges, and include this page in your package. You pay
            inbound shipping.
          </p>
        </div>
        <p className="v2fine">
          Your submission has been saved. Please use your submission ID and
          PayPal email to check its status. Contact Swivels Card Shop for the
          shipping destination if it has not already been provided.
        </p>
      </section>
    );
  return (
    <section className="section v2sell">
      <div className="v2sectionhead">
        <span className="v2eyebrow">SELL YOUR POKÉMON BULK</span>
        <h1>Get your bulk estimate</h1>
        <p>Enter your card quantities below. English Near Mint cards only.</p>
      </div>
      <div className="v2pack">
        <h2>Before you ship</h2>
        <ul>
          <li>
            <b>English Near Mint only.</b> Sort cards into the rarity categories
            you submitted.
          </li>
          <li>
            <b>Pack tightly and securely.</b> Fill empty space and tape all box
            edges and seams.
          </li>
          <li>
            <b>No sleeves or rubber bands.</b> Keep stacks neat and separated.
          </li>
          <li>
            <b>Customer pays shipping.</b> Include your submission ID inside the
            package.
          </li>
        </ul>
        <p>
          Cards are inspected before payment. Rejected submissions may require
          customer-paid return shipping; see the{" "}
          <Link to="/bulk-terms">Bulk Terms</Link>.{" "}
          <Link to="/how-to-ship">
            <b>Read our step-by-step shipping guide</b>
          </Link>
        </p>
      </div>
      <form className="v2formgrid" onSubmit={submit}>
        <div className="panel v2calc">
          <h2>1. Your cards</h2>
          {Object.keys(labels).map((k) => (
            <div className="v2rate" key={k}>
              <div>
                <b>{labels[k]}</b>
                <small>{money(rates[k])} / 1,000</small>
              </div>
              <label className="v2quantity">
                <span className="sr-only">{labels[k]} quantity</span>
                <input
                  inputMode="numeric"
                  type="text"
                  pattern="[0-9,]*"
                  autoComplete="off"
                  maxLength={9}
                  placeholder="0"
                  value={q[k]}
                  onChange={(e) =>
                    setQ((prev) => ({
                      ...prev,
                      [k]: formatQuantity(e.target.value),
                    }))
                  }
                />
              </label>
              <strong>{money((quantityNumber(q[k]) / 1000) * rates[k])}</strong>
            </div>
          ))}
          <div className="v2total">
            <span>Estimated payout</span>
            <strong>{money(total)}</strong>
          </div>
          <p className="v2fine">
            Final payout is based on accepted quantities and condition after
            inspection.
          </p>
        </div>
        <div className="panel v2customer">
          <h2>2. Your information</h2>
          <label>
            Full Name <span className="requiredMark">*</span>
            <input
              required
              autoComplete="name"
              maxLength="120"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Your full name"
            />
          </label>
          <label>
            PayPal Email <span className="requiredMark">*</span>
            <input
              required
              type="email"
              autoComplete="email"
              maxLength="254"
              value={f.paypal_email}
              onChange={(e) => setF({ ...f, paypal_email: e.target.value })}
              placeholder="name@example.com"
            />
          </label>
          <label>
            Additional Notes (optional)
            <textarea
              maxLength="1500"
              rows="3"
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              placeholder="Anything we should know?"
            />
          </label>
          <div className="v2notice">
            PayPal payment is typically sent within{" "}
            <b>1–2 business days after we receive and verify</b> your cards.
          </div>
          <label className="v2agree">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              required
            />
            <span>
              I agree to the <Link to="/bulk-terms">Bulk Submission Terms</Link>{" "}
              and <Link to="/terms">Terms & Conditions</Link>.
            </span>
          </label>
          <button className="btn wide" disabled={busy || !valid || !agreed}>
            {busy ? "Submitting…" : "Submit My Bulk →"}
          </button>
          {msg && (
            <p className="v2error" role="alert">
              {msg}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
