import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api, money } from "../api";
import { Card, Badge, Button } from "../components/Card";

interface Turn {
  id: string;
  speaker: "agent" | "customer" | "system";
  text: string;
  created_at: string;
}

interface CallData {
  call: {
    id: string;
    customer_id: string;
    status: string;
    origin: string;
    outcome: string | null;
    summary: string | null;
  };
  turns: Turn[];
  invoices: { id: string; invoice_number: string; outstanding_amount: number; currency: string }[];
}

export function CallDetail() {
  const { id } = useParams();
  const [data, setData] = useState<CallData | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = () => {
    if (!id) return;
    api.get<CallData>(`/calls/${id}`).then(setData);
  };
  useEffect(load, [id]);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [data?.turns.length]);

  if (!data) return <div>Loading…</div>;
  const isLive = data.call.status === "in_progress";

  const send = async () => {
    if (!input.trim() || !id) return;
    setSending(true);
    const text = input;
    setInput("");
    try {
      await api.post(`/calls/${id}/turn`, { text });
      load();
    } finally {
      setSending(false);
    }
  };

  const endCall = async (outcome: string) => {
    if (!id) return;
    await api.post(`/calls/${id}/end`, { outcome });
    load();
  };

  return (
    <div className="space-y-4">
      <div>
        <Link to={`/customers/${data.call.customer_id}`} className="text-sm text-violet-700">
          ← Back to customer
        </Link>
        <div className="flex items-center gap-2 mt-1">
          <h1 className="text-xl font-semibold">Call</h1>
          <Badge color={data.call.status === "completed" ? "green" : isLive ? "violet" : "amber"}>{data.call.status}</Badge>
          <Badge color={data.call.origin === "manual" ? "blue" : "slate"}>{data.call.origin}</Badge>
        </div>
      </div>

      <Card>
        <div className="text-xs text-slate-500 mb-1">Invoices discussed this call</div>
        <div className="flex flex-wrap gap-2">
          {data.invoices.map((i) => (
            <Badge key={i.id}>
              {i.invoice_number} — {money(i.outstanding_amount, i.currency)}
            </Badge>
          ))}
        </div>
      </Card>

      <Card>
        <div className="text-xs text-slate-400 mb-3">
          Browser text/voice simulation of the Sarvam-powered call. In production this turn-by-turn exchange happens
          over a live phone call; the agent logic, tool calls and backend state updates here are the same either way.
        </div>
        <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
          {data.turns.map((t) => (
            <div key={t.id} className={`flex ${t.speaker === "customer" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${
                  t.speaker === "agent"
                    ? "bg-violet-50 text-violet-900"
                    : t.speaker === "customer"
                    ? "bg-slate-800 text-white"
                    : "bg-amber-50 text-amber-800 text-xs italic"
                }`}
              >
                {t.text}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {isLive ? (
          <div className="mt-4 flex gap-2">
            <input
              className="flex-1 border border-slate-300 rounded-md px-3 py-2 text-sm"
              placeholder="Type the customer's reply… (e.g. 'Send me the link for the first one')"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              disabled={sending}
            />
            <Button onClick={send} disabled={sending || !input.trim()}>
              Send
            </Button>
            <Button variant="danger" onClick={() => endCall("no_answer")}>
              Mark no-answer &amp; end
            </Button>
          </div>
        ) : (
          <div className="mt-4 text-sm text-slate-600">
            <div className="font-medium">Summary</div>
            <div>{data.call.summary || "No actions recorded."}</div>
          </div>
        )}
      </Card>
    </div>
  );
}
