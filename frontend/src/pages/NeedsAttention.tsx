import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmtDateTime } from "../api";
import { Card, Badge, Button } from "../components/Card";

interface Escalation {
  id: string;
  customer_id: string;
  customer_name: string;
  invoice_id: string | null;
  invoice_number: string | null;
  reason: string;
  detail: string | null;
  status: string;
  created_at: string;
}

const reasonLabel: Record<string, string> = {
  dispute: "Dispute",
  already_paid_claim: "Claims already paid",
  human_request: "Human / discount request",
  discount_request: "Discount request",
  attempt_limit: "Attempt limit reached",
  wrong_recipient: "Wrong recipient / opt-out",
  other: "Other",
};

export function NeedsAttention() {
  const [items, setItems] = useState<Escalation[]>([]);
  const [tab, setTab] = useState<"open" | "resolved">("open");

  const load = () => api.get<Escalation[]>(`/escalations?status=${tab}`).then(setItems);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const resolve = async (id: string, opts: { resume_collection?: boolean; verified_paid?: boolean }) => {
    await api.post(`/escalations/${id}/resolve`, { resolution: "resolved by business user", ...opts });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Needs Attention</h1>
        <div className="flex gap-1 text-sm">
          <button
            className={`px-3 py-1 rounded-md ${tab === "open" ? "bg-violet-100 text-violet-800" : "text-slate-500"}`}
            onClick={() => setTab("open")}
          >
            Open
          </button>
          <button
            className={`px-3 py-1 rounded-md ${tab === "resolved" ? "bg-violet-100 text-violet-800" : "text-slate-500"}`}
            onClick={() => setTab("resolved")}
          >
            Resolved
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {items.map((it) => (
          <Card key={it.id}>
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Badge color="amber">{reasonLabel[it.reason] || it.reason}</Badge>
                  <Link to={`/customers/${it.customer_id}`} className="font-medium text-violet-700">
                    {it.customer_name}
                  </Link>
                  {it.invoice_id && (
                    <Link to={`/invoices/${it.invoice_id}`} className="text-sm text-slate-500">
                      ({it.invoice_number})
                    </Link>
                  )}
                </div>
                {it.detail && <p className="text-sm text-slate-600 mt-1">"{it.detail}"</p>}
                <p className="text-xs text-slate-400 mt-1">{fmtDateTime(it.created_at)}</p>
              </div>
              {tab === "open" && (
                <div className="flex gap-2 shrink-0">
                  {it.reason === "already_paid_claim" && (
                    <Button variant="primary" onClick={() => resolve(it.id, { verified_paid: true })}>
                      Verify payment
                    </Button>
                  )}
                  {it.invoice_id && (
                    <Button variant="secondary" onClick={() => resolve(it.id, { resume_collection: true })}>
                      Resume collection
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => resolve(it.id, {})}>
                    Mark resolved
                  </Button>
                </div>
              )}
            </div>
          </Card>
        ))}
        {items.length === 0 && (
          <Card>
            <p className="text-slate-400 text-sm">Nothing here.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
