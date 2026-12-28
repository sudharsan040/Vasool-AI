import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api, money, fmtDate, fmtDateTime } from "../api";
import { Card, Badge, Button } from "../components/Card";

interface InvoiceDetailData {
  invoice: {
    id: string;
    customer_id: string;
    invoice_number: string;
    due_date: string;
    original_amount: number;
    outstanding_amount: number;
    currency: string;
    financial_state: string;
    operational_state: string;
    pause_reason: string | null;
    notes: string | null;
  };
  payments: { id: string; amount: number; method: string; reference: string | null; received_date: string }[];
  commitments: { id: string; amount: number; commit_date: string; status: string }[];
  paymentLinks: { id: string; token: string; amount: number; status: string; expires_at: string }[];
  escalations: { id: string; reason: string; status: string; detail: string | null; created_at: string }[];
}

export function InvoiceDetail() {
  const { id } = useParams();
  const [data, setData] = useState<InvoiceDetailData | null>(null);
  const [form, setForm] = useState({ amount: "", received_date: "", method: "bank_transfer", reference: "" });

  const load = () => {
    if (!id) return;
    api.get<InvoiceDetailData>(`/invoices/${id}`).then(setData);
  };
  useEffect(load, [id]);

  if (!data) return <div>Loading…</div>;
  const inv = data.invoice;

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post("/payments/external", {
      invoice_id: inv.id,
      amount: Number(form.amount),
      received_date: form.received_date || undefined,
      method: form.method,
      reference: form.reference,
    });
    setForm({ amount: "", received_date: "", method: "bank_transfer", reference: "" });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/customers/${inv.customer_id}`} className="text-sm text-violet-700">
          ← Back to customer
        </Link>
        <h1 className="text-xl font-semibold mt-1">Invoice {inv.invoice_number}</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <div className="text-xs text-slate-500">Original amount</div>
          <div className="text-lg font-semibold">{money(inv.original_amount, inv.currency)}</div>
          <div className="text-xs text-slate-500 mt-3">Outstanding</div>
          <div className="text-lg font-semibold">{money(inv.outstanding_amount, inv.currency)}</div>
          <div className="text-xs text-slate-500 mt-3">Due date</div>
          <div>{fmtDate(inv.due_date)}</div>
        </Card>
        <Card>
          <div className="text-xs text-slate-500 mb-1">Financial state</div>
          <Badge color={inv.financial_state === "paid" ? "green" : inv.financial_state === "partially_paid" ? "blue" : "slate"}>
            {inv.financial_state}
          </Badge>
          <div className="text-xs text-slate-500 mt-3 mb-1">Operational state</div>
          <Badge>{inv.operational_state}</Badge>
          {inv.pause_reason && <div className="text-xs text-amber-600 mt-2">Paused: {inv.pause_reason}</div>}
          {inv.notes && <div className="text-xs text-slate-500 mt-2">Notes: {inv.notes}</div>}
        </Card>
        <Card>
          <h2 className="font-semibold mb-2">Record external payment</h2>
          <form onSubmit={recordPayment} className="space-y-2 text-sm">
            <input
              type="number"
              placeholder="Amount"
              className="w-full border border-slate-300 rounded-md px-2 py-1"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              max={inv.outstanding_amount}
              required
            />
            <input
              type="date"
              className="w-full border border-slate-300 rounded-md px-2 py-1"
              value={form.received_date}
              onChange={(e) => setForm({ ...form, received_date: e.target.value })}
            />
            <select
              className="w-full border border-slate-300 rounded-md px-2 py-1"
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
            >
              <option value="bank_transfer">Bank transfer</option>
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="other">Other</option>
            </select>
            <input
              placeholder="Reference (optional)"
              className="w-full border border-slate-300 rounded-md px-2 py-1"
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
            <Button type="submit" disabled={inv.financial_state === "paid"}>
              Record payment
            </Button>
          </form>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-semibold mb-3">Payment links</h2>
          <ul className="text-sm space-y-2">
            {data.paymentLinks.map((l) => (
              <li key={l.id} className="flex items-center justify-between">
                <span>
                  {money(l.amount, inv.currency)} — <Badge color={l.status === "paid" ? "green" : l.status === "active" ? "violet" : "slate"}>{l.status}</Badge>
                </span>
                {l.status === "active" && (
                  <a className="text-violet-700 text-xs" href={`/pay/${l.token}`} target="_blank" rel="noreferrer">
                    Open checkout ↗
                  </a>
                )}
              </li>
            ))}
            {data.paymentLinks.length === 0 && <li className="text-slate-400">No payment links yet.</li>}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold mb-3">Commitments</h2>
          <ul className="text-sm space-y-2">
            {data.commitments.map((c) => (
              <li key={c.id}>
                {money(c.amount, inv.currency)} by {fmtDate(c.commit_date)} — <Badge>{c.status}</Badge>
              </li>
            ))}
            {data.commitments.length === 0 && <li className="text-slate-400">No commitments yet.</li>}
          </ul>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold mb-3">Payments received</h2>
        <ul className="text-sm space-y-2">
          {data.payments.map((p) => (
            <li key={p.id}>
              {money(p.amount, inv.currency)} via {p.method} on {fmtDateTime(p.received_date)} {p.reference && `(${p.reference})`}
            </li>
          ))}
          {data.payments.length === 0 && <li className="text-slate-400">No payments recorded yet.</li>}
        </ul>
      </Card>

      <Card>
        <h2 className="font-semibold mb-3">Escalations</h2>
        <ul className="text-sm space-y-2">
          {data.escalations.map((e) => (
            <li key={e.id}>
              <Badge color={e.status === "open" ? "amber" : "green"}>{e.status}</Badge> {e.reason} — {e.detail}{" "}
              <span className="text-slate-400">{fmtDateTime(e.created_at)}</span>
            </li>
          ))}
          {data.escalations.length === 0 && <li className="text-slate-400">No escalations.</li>}
        </ul>
      </Card>
    </div>
  );
}
