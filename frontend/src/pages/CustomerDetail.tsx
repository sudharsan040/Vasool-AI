import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { api, money, fmtDate, fmtDateTime } from "../api";
import { Card, Badge, Button } from "../components/Card";

interface Invoice {
  id: string;
  invoice_number: string;
  due_date: string;
  outstanding_amount: number;
  currency: string;
  financial_state: string;
  operational_state: string;
}

interface EligibilityEntry {
  invoice: Invoice;
  eligible: boolean;
  daysOverdue: number;
  reason: string;
}

interface CustomerDetailData {
  customer: {
    id: string;
    display_name: string;
    contact_name: string | null;
    phone: string | null;
    email: string | null;
    preferred_language: string;
    contact_verified: number;
    contact_consent: number;
    opted_out: number;
  };
  invoices: Invoice[];
  eligibility: { all: EligibilityEntry[]; eligible: EligibilityEntry[]; eligibleTotal: number };
  calls: { id: string; origin: string; status: string; outcome: string | null; created_at: string }[];
  commitments: { id: string; invoice_id: string; amount: number; commit_date: string; status: string }[];
  activity: { id: string; kind: string; detail: string; created_at: string }[];
  escalations: { id: string; reason: string; status: string; created_at: string }[];
  callGate: { ok: boolean; reason?: string };
}

export function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<CustomerDetailData | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [contactForm, setContactForm] = useState({ phone: "", email: "", contact_verified: false, contact_consent: false });

  const load = () => {
    if (!id) return;
    api.get<CustomerDetailData>(`/customers/${id}`).then((d) => {
      setData(d);
      setContactForm({
        phone: d.customer.phone || "",
        email: d.customer.email || "",
        contact_verified: !!d.customer.contact_verified,
        contact_consent: !!d.customer.contact_consent,
      });
    });
  };

  useEffect(load, [id]);

  if (!data) return <div>Loading…</div>;

  const toggle = (invId: string) => {
    const next = new Set(selected);
    next.has(invId) ? next.delete(invId) : next.add(invId);
    setSelected(next);
  };

  const initiateCall = async (overrideHours = false) => {
    setError(null);
    try {
      const result = await api.post<{ callId: string }>("/calls/initiate", {
        customer_id: id,
        invoice_ids: selected.size > 0 ? Array.from(selected) : undefined,
        override_calling_hours: overrideHours,
      });
      navigate(`/calls/${result.callId}`);
    } catch (e: any) {
      if (e.body?.callingHoursBlock) {
        if (confirm("Outside permitted calling hours (10am-5pm IST). Override for this demo call?")) {
          initiateCall(true);
          return;
        }
      }
      setError(e.message);
    }
  };

  const saveContact = async () => {
    await api.patch(`/customers/${id}`, contactForm);
    setEditing(false);
    load();
  };

  const stateColor = (s: string) => (s === "paid" ? "green" : s === "partially_paid" ? "blue" : "slate");

  return (
    <div className="space-y-6">
      <div>
        <Link to="/invoices" className="text-sm text-violet-700">
          ← All invoices
        </Link>
        <h1 className="text-xl font-semibold mt-1">{data.customer.display_name}</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold">Contact &amp; language</h2>
            <Button variant="ghost" onClick={() => setEditing((e) => !e)}>
              {editing ? "Cancel" : "Edit"}
            </Button>
          </div>
          {editing ? (
            <div className="space-y-2 text-sm">
              <input
                className="w-full border border-slate-300 rounded-md px-2 py-1"
                placeholder="Phone"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
              />
              <input
                className="w-full border border-slate-300 rounded-md px-2 py-1"
                placeholder="Email"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
              />
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={contactForm.contact_verified}
                  onChange={(e) => setContactForm({ ...contactForm, contact_verified: e.target.checked })}
                />
                Contact verified
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={contactForm.contact_consent}
                  onChange={(e) => setContactForm({ ...contactForm, contact_consent: e.target.checked })}
                />
                Consent to receive calls/emails
              </label>
              <Button onClick={saveContact}>Save</Button>
            </div>
          ) : (
            <div className="text-sm space-y-1">
              <div>{data.customer.contact_name || "—"}</div>
              <div>{data.customer.phone || "—"}</div>
              <div>{data.customer.email || "—"}</div>
              <div>Language: {data.customer.preferred_language.toUpperCase()}</div>
              <div className="flex gap-2 pt-1">
                {data.customer.contact_verified ? <Badge color="green">Verified</Badge> : <Badge color="red">Unverified</Badge>}
                {data.customer.contact_consent ? <Badge color="green">Consented</Badge> : <Badge color="red">No consent</Badge>}
                {!!data.customer.opted_out && <Badge color="red">Opted out</Badge>}
              </div>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-semibold mb-2">Eligible for a call now</h2>
          <div className="text-2xl font-semibold">{money(data.eligibility.eligibleTotal)}</div>
          <div className="text-sm text-slate-500">{data.eligibility.eligible.length} invoice(s)</div>
        </Card>

        <Card>
          <h2 className="font-semibold mb-2">Initiate AI call</h2>
          {!data.callGate.ok && <p className="text-xs text-red-600 mb-2">{data.callGate.reason}</p>}
          <Button onClick={() => initiateCall(false)} disabled={!data.callGate.ok || data.eligibility.eligible.length === 0}>
            {selected.size > 0 ? `Call about ${selected.size} selected invoice(s)` : "Call about all eligible invoices"}
          </Button>
          {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
        </Card>
      </div>

      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="py-2 px-4"></th>
              <th className="py-2 px-4">Invoice</th>
              <th className="py-2 px-4">Due</th>
              <th className="py-2 px-4">Outstanding</th>
              <th className="py-2 px-4">Eligible?</th>
              <th className="py-2 px-4">State</th>
            </tr>
          </thead>
          <tbody>
            {data.eligibility.all.map((e) => (
              <tr key={e.invoice.id} className="border-t border-slate-100">
                <td className="py-2 px-4">
                  {e.eligible && (
                    <input type="checkbox" checked={selected.has(e.invoice.id)} onChange={() => toggle(e.invoice.id)} />
                  )}
                </td>
                <td className="py-2 px-4">
                  <Link to={`/invoices/${e.invoice.id}`} className="text-violet-700 font-medium">
                    {e.invoice.invoice_number}
                  </Link>
                </td>
                <td className="py-2 px-4">{fmtDate(e.invoice.due_date)}</td>
                <td className="py-2 px-4">{money(e.invoice.outstanding_amount, e.invoice.currency)}</td>
                <td className="py-2 px-4">
                  {e.eligible ? <Badge color="green">Eligible — {e.reason}</Badge> : <Badge color="slate">{e.reason}</Badge>}
                </td>
                <td className="py-2 px-4">
                  <Badge color={stateColor(e.invoice.financial_state)}>{e.invoice.financial_state}</Badge>{" "}
                  <Badge>{e.invoice.operational_state}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <h2 className="font-semibold mb-3">Calls</h2>
          <ul className="text-sm space-y-2">
            {data.calls.map((c) => (
              <li key={c.id}>
                <Link to={`/calls/${c.id}`} className="text-violet-700">
                  {c.origin} call — {c.status}
                </Link>{" "}
                <span className="text-slate-400">{fmtDateTime(c.created_at)}</span> {c.outcome && <Badge>{c.outcome}</Badge>}
              </li>
            ))}
            {data.calls.length === 0 && <li className="text-slate-400">No calls yet.</li>}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold mb-3">Activity timeline</h2>
          <ul className="text-sm space-y-2 max-h-64 overflow-y-auto">
            {data.activity.map((a) => (
              <li key={a.id} className="flex gap-2">
                <span className="text-slate-400 shrink-0">{fmtDateTime(a.created_at)}</span>
                <span>{a.detail}</span>
              </li>
            ))}
            {data.activity.length === 0 && <li className="text-slate-400">No activity yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
