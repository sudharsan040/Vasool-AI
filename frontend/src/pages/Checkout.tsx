import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api, money } from "../api";

interface LinkInfo {
  status: string;
  amount: number;
  currency: string;
  invoiceNumber: string;
  customerName: string;
  creditorName: string;
  expiresAt: string;
}

export function Checkout() {
  const { token } = useParams();
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(false);

  const load = () => {
    if (!token) return;
    api
      .get<LinkInfo>(`/checkout/${token}`)
      .then(setInfo)
      .catch((e) => setError(e.message));
  };
  useEffect(load, [token]);

  const pay = async () => {
    setPaying(true);
    setError(null);
    try {
      await api.post(`/checkout/${token}/pay`);
      setDone(true);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="text-xs uppercase tracking-wide text-slate-400 mb-1">Secure demo checkout</div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {info && (
          <>
            <h1 className="text-lg font-semibold">{info.creditorName}</h1>
            <p className="text-sm text-slate-500 mb-4">Invoice {info.invoiceNumber} for {info.customerName}</p>
            <div className="text-3xl font-semibold mb-1">{money(info.amount, info.currency)}</div>
            <p className="text-xs text-slate-400 mb-6">
              This is a simulated checkout for demonstration only. No real money, card details, UPI credentials, OTPs
              or banking passwords are collected.
            </p>
            {info.status === "paid" || done ? (
              <div className="bg-emerald-50 text-emerald-700 text-sm rounded-md px-3 py-3 text-center">
                ✓ Payment confirmed. Thank you.
              </div>
            ) : info.status !== "active" ? (
              <div className="bg-slate-100 text-slate-500 text-sm rounded-md px-3 py-3 text-center">
                This link is no longer valid ({info.status}).
              </div>
            ) : (
              <button
                onClick={pay}
                disabled={paying}
                className="w-full bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 text-white rounded-md py-2.5 font-medium text-sm"
              >
                {paying ? "Processing…" : `Pay ${money(info.amount, info.currency)} (simulated)`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
