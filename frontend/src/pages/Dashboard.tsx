import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, money } from "../api";
import { StatCard, Card, Button } from "../components/Card";

interface DashboardData {
  configured: boolean;
  business?: { name: string };
  totalOutstanding: number;
  overdueBalance: number;
  overdueInvoiceCount: number;
  invoicesNeedingFollowUp: number;
  customersNeedingFollowUp: number;
  activeCommitments: number;
  activeCommitmentsTotal: number;
  paymentsReceivedCount: number;
  paymentsReceivedTotal: number;
  needsAttentionCount: number;
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = () => api.get<DashboardData>("/dashboard").then(setData);
  useEffect(() => {
    load();
  }, []);

  if (!data) return <div>Loading…</div>;
  if (!data.configured) {
    return (
      <Card>
        <h2 className="text-lg font-semibold mb-2">Welcome to Vasool AI</h2>
        <p className="text-sm text-slate-600 mb-4">Set up your business first to start importing invoices.</p>
        <Link to="/setup">
          <Button>Go to Business Setup</Button>
        </Link>
      </Card>
    );
  }

  const runScheduler = async () => {
    setRunning(true);
    setMessage(null);
    try {
      const result = await api.post<{ queued: string[]; skipped: { customerId: string; reason: string }[] }>(
        "/calls/scheduler/run"
      );
      setMessage(`Queued ${result.queued.length} automated call(s). Skipped ${result.skipped.length}.`);
      load();
    } finally {
      setRunning(false);
    }
  };

  const advanceClock = async (days: number) => {
    await api.post("/calls/clock/advance", { days });
    setMessage(`Advanced test clock by ${days} day(s).`);
    load();
  };

  const resetClock = async () => {
    await api.post("/calls/clock/reset");
    setMessage("Test clock reset to real time.");
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{data.business?.name} — Collections Dashboard</h1>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Outstanding" value={money(data.totalOutstanding)} />
        <StatCard label="Overdue Balance" value={money(data.overdueBalance)} sub={`${data.overdueInvoiceCount} invoices`} tone="warn" />
        <StatCard label="Customers Needing Follow-up" value={String(data.customersNeedingFollowUp)} />
        <StatCard label="Needs Attention" value={String(data.needsAttentionCount)} tone={data.needsAttentionCount > 0 ? "warn" : "default"} />
        <StatCard label="Active Commitments" value={String(data.activeCommitments)} sub={money(data.activeCommitmentsTotal)} tone="good" />
        <StatCard label="Payments Received" value={String(data.paymentsReceivedCount)} sub={money(data.paymentsReceivedTotal)} tone="good" />
      </div>

      <Card>
        <h2 className="font-semibold mb-3">Demo controls</h2>
        <p className="text-xs text-slate-500 mb-3">
          Use these to drive the demo without waiting for real time to pass. The scheduler respects calling hours
          (10am–5pm IST) and all other eligibility rules.
        </p>
        <div className="flex flex-wrap gap-2 items-center">
          <Button onClick={runScheduler} disabled={running}>
            Run scheduler check now
          </Button>
          <Button variant="secondary" onClick={() => advanceClock(1)}>
            Advance clock +1 day
          </Button>
          <Button variant="secondary" onClick={() => advanceClock(3)}>
            Advance clock +3 days
          </Button>
          <Button variant="ghost" onClick={resetClock}>
            Reset clock
          </Button>
        </div>
        {message && <p className="text-sm text-violet-700 mt-3">{message}</p>}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/invoices">
          <Card className="hover:border-violet-300 cursor-pointer h-full">
            <div className="font-medium">Invoices</div>
            <div className="text-sm text-slate-500">Add, import, review</div>
          </Card>
        </Link>
        <Link to="/calls">
          <Card className="hover:border-violet-300 cursor-pointer h-full">
            <div className="font-medium">Call queue &amp; history</div>
            <div className="text-sm text-slate-500">Manual &amp; automated calls</div>
          </Card>
        </Link>
        <Link to="/needs-attention">
          <Card className="hover:border-violet-300 cursor-pointer h-full">
            <div className="font-medium">Needs Attention</div>
            <div className="text-sm text-slate-500">Disputes, claims, escalations</div>
          </Card>
        </Link>
      </div>
    </div>
  );
}
