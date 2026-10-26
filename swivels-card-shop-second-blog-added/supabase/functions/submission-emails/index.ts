// Supabase Database Webhook (INSERT on public.submissions) -> Resend transactional email.
// Deploy with JWT verification disabled; authenticate the webhook using WEBHOOK_SECRET.
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "'":"&#39;" }[c] || c));
const format = (n: unknown) => Number(n || 0).toLocaleString("en-US");
const money = (n: unknown) => new Intl.NumberFormat("en-US", { style:"currency", currency:"USD" }).format(Number(n || 0));
Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const secret = Deno.env.get("WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-webhook-secret") !== secret) return json(401, { error: "Unauthorized" });
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("EMAIL_FROM");
  const owner = Deno.env.get("SHOP_OWNER_EMAIL");
  if (!apiKey || !from || !owner) return json(500, { error: "Email service not configured" });
  let payload;
  try { payload = await req.json(); } catch { return json(400, { error: "Invalid JSON" }); }
  const s = payload?.record;
  if (payload?.table !== "submissions" || !s || s.type !== "bulk") return json(200, { skipped: true });
  if (payload?.type === "UPDATE") {
    const previous = payload?.old_record;
    if (!previous || previous.status === s.status) return json(200, { skipped: true, reason: "Status unchanged" });
    const id = String(s.public_id || "");
    const email = String(s.email || s.paypal_email || "").trim();
    if (!/^SWB-[0-9]+$/.test(id) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "Invalid submission email" });
    const allowed = ["Submitted", "In Transit", "Received", "Verifying", "Verified", "Payment Sent", "Completed", "Cancelled"];
    if (!allowed.includes(String(s.status))) return json(400, { error: "Unknown status" });
    const message: Record<string, string> = {
      "Submitted": "Your bulk submission has been recorded.",
      "In Transit": "Your bulk shipment is on its way to us.",
      "Received": "We have received your bulk shipment.",
      "Verifying": "We are checking your cards and verifying quantities and condition.",
      "Verified": "Verification is complete. Your final payout is shown below if available.",
      "Payment Sent": "Your payment has been marked as sent. Please check your PayPal account.",
      "Completed": "Your bulk submission has been completed. Thank you!",
      "Cancelled": "Your bulk submission has been marked as cancelled. Contact us if you have questions."
    };
    const status = String(s.status);
    const header = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#142c55"><h1 style="color:#1949bd">Swivels Card Shop</h1>`;
    const trackingUrl = "https://swivelscardshop.com/track";
    const payout = s.final_payout == null ? "" : `<p><strong>Final payout:</strong> ${money(s.final_payout)}</p>`;
    const note = s.public_note ? `<p><strong>Update from our team:</strong> ${esc(s.public_note)}</p>` : "";
    const html = `${header}<h2>Bulk submission status update</h2><p>Hi ${esc(s.customer_name)},</p><p>${esc(message[status])}</p><p><strong>Submission ID:</strong> ${esc(id)}</p><p><strong>Previous status:</strong> ${esc(previous.status)}</p><p><strong>New status:</strong> ${esc(status)}</p>${payout}${note}<p><a href="${trackingUrl}" style="display:inline-block;background:#1949bd;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">Track Your Submission</a></p><p>Use your submission ID and email address to view your latest status.</p></div>`;
    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("EMAIL_FROM");
    if (!apiKey || !from) return json(500, { error: "Email service not configured" });
    const idempotency = `bulk-status-${id}-${String(s.updated_at || "")}-${status}`;
    try {
      const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotency }, body: JSON.stringify({ from, to: [email], subject: `Swivels Card Shop ${id} — ${status}`, html }) });
      if (!res.ok) throw new Error(`Resend returned ${res.status}: ${(await res.text()).slice(0, 400)}`);
      return json(200, { sent: true, status });
    } catch (err) { console.error("Status email failure", String(err)); return json(502, { error: "Status email failed" }); }
  }
  if (payload?.type !== "INSERT") return json(200, { skipped: true });
  const id = String(s.public_id || "");
  const email = String(s.paypal_email || s.email || "").trim();
  if (!/^SWB-[0-9]+$/.test(id) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "Invalid submission" });
  const rows = [
    ["Common / Uncommon", s.common_qty], ["Holo / Reverse Holo", s.holo_qty],
    ["V / EX", s.vex_qty], ["Energy / Code Cards", s.energy_qty],
  ].map(([label, count]) => `<tr><td style="padding:8px;border-bottom:1px solid #ddd">${esc(label)}</td><td style="padding:8px;border-bottom:1px solid #ddd;text-align:right">${format(count)}</td></tr>`).join("");
  const detail = `<p><strong>Submission ID:</strong> ${esc(id)}</p><p><strong>Name:</strong> ${esc(s.customer_name)}</p><p><strong>PayPal email:</strong> ${esc(email)}</p><table style="width:100%;border-collapse:collapse">${rows}</table><p><strong>Estimated payout:</strong> ${money(s.estimated_payout)}</p><p><strong>Notes:</strong> ${esc(s.notes || "None")}</p>`;
  const header = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#142c55"><h1 style="color:#1949bd">Swivels Card Shop</h1>`;
  const adminUrl = "https://swivelscardshop.com/admin";
  const adminLink = `<p style="margin:24px 0"><a href="${adminUrl}" style="display:inline-block;background:#1949bd;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Open Admin Center</a></p><p><a href="${adminUrl}">${adminUrl}</a></p><p>Sign in to review this submission and update its status.</p>`;
  const send = async (to: string, subject: string, html: string, idempotency: string) => {
    const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotency }, body: JSON.stringify({ from, to: [to], subject, html }) });
    if (!res.ok) throw new Error(`Resend returned ${res.status}: ${(await res.text()).slice(0, 400)}`);
  };
  // Two independent sends, each with a stable idempotency key to avoid duplicates on webhook retry.
  const result = await Promise.allSettled([
    send(owner, `New Pokémon bulk submission ${id} — ${s.customer_name}`, `${header}<h2>New bulk submission</h2>${detail}${adminLink}</div>`, `bulk-${id}-owner`),
    send(email, `Your Swivels Card Shop submission ${id}`, `${header}<h2>We received your bulk submission!</h2><p>Thank you, ${esc(s.customer_name)}. Here is a copy of your submission:</p>${detail}<p>Next: sort and securely pack your English Near Mint cards, include your submission ID inside the package, and ship at your expense. Payment is usually sent within 1–2 business days after we receive and verify the cards. Final payout may differ after inspection.</p><p>Keep this email for your records.</p></div>`, `bulk-${id}-customer`),
  ]);
  if (result.some(r => r.status === "rejected")) {
    console.error("Submission email failure", result.map(r => r.status === "rejected" ? String(r.reason) : "ok"));
    return json(502, { error: "One or more emails failed; check function logs" });
  }
  return json(200, { sent: true });
});
