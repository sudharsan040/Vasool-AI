import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmtDateTime } from "../api";
import { Card, Badge } from "../components/Card";

interface Call {
  id: string;
  customer_name: string;
  origin: string;
  status: string;
  outcome: string | null;
  attempt_number: number;
  created_at: string;
}

export function Calls() {
  const [calls, setCalls] = useState<Call[]>([]);
  useEffect(() => {
    api.get<Call[]>("/calls").then(setCalls);
  }, []);

  const statusColor = (s: string) =>
    s === "completed" ? "green" : s === "failed" || s === "cancelled" ? "red" : s === "in_progress" ? "violet" : "amber";

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Call queue &amp; history</h1>
      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="py-2 px-4">Customer</th>
              <th className="py-2 px-4">Origin</th>
              <th className="py-2 px-4">Status</th>
              <th className="py-2 px-4">Attempt</th>
              <th className="py-2 px-4">Outcome</th>
              <th className="py-2 px-4">Scheduled / created</th>
            </tr>
          </thead>
          <tbody>
            {calls.map((c) => (
              <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="py-2 px-4">
                  <Link to={`/calls/${c.id}`} className="text-violet-700 font-medium">
                    {c.customer_name}
                  </Link>
                </td>
                <td className="py-2 px-4">
                  <Badge color={c.origin === "manual" ? "blue" : "slate"}>{c.origin}</Badge>
                </td>
                <td className="py-2 px-4">
                  <Badge color={statusColor(c.status)}>{c.status}</Badge>
                </td>
                <td className="py-2 px-4">{c.attempt_number}</td>
                <td className="py-2 px-4">{c.outcome || "—"}</td>
                <td className="py-2 px-4 text-slate-500">{fmtDateTime(c.created_at)}</td>
              </tr>
            ))}
            {calls.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-400">
                  No calls yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
