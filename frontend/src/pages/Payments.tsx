import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, money, fmtDateTime } from "../api";
import { Card, Badge } from "../components/Card";

interface Payment {
  id: string;
  customer_name: string;
  invoice_number: string;
  invoice_id: string;
  amount: number;
  method: string;
  reference: string | null;
  received_date: string;
}

export function Payments() {
  const [payments, setPayments] = useState<Payment[]>([]);
  useEffect(() => {
    api.get<Payment[]>("/payments").then(setPayments);
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Payments received</h1>
      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="py-2 px-4">Customer</th>
              <th className="py-2 px-4">Invoice</th>
              <th className="py-2 px-4">Amount</th>
              <th className="py-2 px-4">Method</th>
              <th className="py-2 px-4">Received</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="py-2 px-4">{p.customer_name}</td>
                <td className="py-2 px-4">
                  <Link to={`/invoices/${p.invoice_id}`} className="text-violet-700">
                    {p.invoice_number}
                  </Link>
                </td>
                <td className="py-2 px-4">{money(p.amount)}</td>
                <td className="py-2 px-4">
                  <Badge color={p.method === "simulated_checkout" ? "violet" : "slate"}>{p.method}</Badge>
                </td>
                <td className="py-2 px-4 text-slate-500">{fmtDateTime(p.received_date)}</td>
              </tr>
            ))}
            {payments.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  No payments yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
