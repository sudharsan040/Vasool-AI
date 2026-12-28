import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, money, fmtDate } from "../api";
import { Card, Button, Badge } from "../components/Card";

interface Invoice {
  id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  due_date: string;
  original_amount: number;
  outstanding_amount: number;
  currency: string;
  financial_state: string;
  operational_state: string;
}

interface Customer {
  id: string;
  display_name: string;
}

interface PreviewRow {
  row: number;
  ok: boolean;
  errors: string[];
  duplicate?: boolean;
  data?: { customerBusinessName: string; invoiceNumber: string; dueDate: string; outstandingAmount: number };
}

export function Invoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; validCount: number; totalCount: number } | null>(null);
  const [importResult, setImportResult] = useState<{ importedCount: number; flagged: any[]; failed: any[] } | null>(null);
  const [form, setForm] = useState({
    customer_id: "",
    invoice_number: "",
    due_date: "",
    original_amount: "",
    outstanding_amount: "",
    notes: "",
  });

  const load = () => {
    api.get<Invoice[]>(`/invoices${search ? `?q=${encodeURIComponent(search)}` : ""}`).then(setInvoices);
    api.get<Customer[]>("/customers").then(setCustomers);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const submitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post("/invoices", {
      ...form,
      original_amount: Number(form.original_amount),
      outstanding_amount: form.outstanding_amount ? Number(form.outstanding_amount) : Number(form.original_amount),
    });
    setShowAdd(false);
    setForm({ customer_id: "", invoice_number: "", due_date: "", original_amount: "", outstanding_amount: "", notes: "" });
    load();
  };

  const doPreview = async () => {
    if (!file) return;
    const result = await api.upload<{ rows: PreviewRow[]; validCount: number; totalCount: number }>(
      "/invoices/import/preview",
      file
    );
    setPreview(result);
    setImportResult(null);
  };

  const doConfirm = async () => {
    if (!file) return;
    const result = await api.upload<{ importedCount: number; flagged: any[]; failed: any[] }>(
      "/invoices/import/confirm",
      file
    );
    setImportResult(result);
    setPreview(null);
    setFile(null);
    load();
  };

  const stateColor = (s: string) =>
    s === "paid" ? "green" : s === "partially_paid" ? "blue" : "slate";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Invoices</h1>
        <div className="flex gap-2">
          <input
            placeholder="Search invoice # or customer…"
            className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button onClick={() => setShowAdd((s) => !s)}>{showAdd ? "Close" : "Add invoice"}</Button>
        </div>
      </div>

      {showAdd && (
        <Card>
          <form onSubmit={submitAdd} className="grid grid-cols-2 gap-3">
            <select
              className="border border-slate-300 rounded-md px-3 py-2 text-sm"
              value={form.customer_id}
              onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
              required
            >
              <option value="">Select customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.display_name}
                </option>
              ))}
            </select>
            <input
              placeholder="Invoice number"
              className="border border-slate-300 rounded-md px-3 py-2 text-sm"
              value={form.invoice_number}
              onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
              required
            />
            <input
              type="date"
              className="border border-slate-300 rounded-md px-3 py-2 text-sm"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              required
            />
            <input
              type="number"
              placeholder="Original amount"
              className="border border-slate-300 rounded-md px-3 py-2 text-sm"
              value={form.original_amount}
              onChange={(e) => setForm({ ...form, original_amount: e.target.value })}
              required
            />
            <input
              type="number"
              placeholder="Outstanding amount (defaults to original)"
              className="border border-slate-300 rounded-md px-3 py-2 text-sm"
              value={form.outstanding_amount}
              onChange={(e) => setForm({ ...form, outstanding_amount: e.target.value })}
            />
            <input
              placeholder="Notes (optional)"
              className="border border-slate-300 rounded-md px-3 py-2 text-sm"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
            <div className="col-span-2">
              <Button type="submit">Save invoice</Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <h2 className="font-semibold mb-2">CSV upload</h2>
        <p className="text-xs text-slate-500 mb-3">
          Columns: customer_business_name, customer_contact_name, customer_phone, customer_email, invoice_number,
          invoice_date, due_date, original_amount, outstanding_amount, currency, notes.
        </p>
        <div className="flex items-center gap-2">
          <input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
          <Button variant="secondary" onClick={doPreview} disabled={!file}>
            Preview
          </Button>
          {preview && (
            <Button onClick={doConfirm} disabled={preview.validCount === 0}>
              Confirm import ({preview.validCount}/{preview.totalCount} valid)
            </Button>
          )}
        </div>

        {preview && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1 pr-3">Row</th>
                  <th className="py-1 pr-3">Status</th>
                  <th className="py-1 pr-3">Details</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.row} className="border-t border-slate-100">
                    <td className="py-1 pr-3">{r.row}</td>
                    <td className="py-1 pr-3">
                      {r.ok ? <Badge color="green">Valid</Badge> : <Badge color="red">Error</Badge>}
                    </td>
                    <td className="py-1 pr-3 text-xs text-slate-600">
                      {r.ok
                        ? `${r.data?.customerBusinessName} — ${r.data?.invoiceNumber} — ${money(r.data?.outstandingAmount || 0)}`
                        : r.errors.join("; ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {importResult && (
          <div className="mt-4 text-sm space-y-1">
            <p className="text-emerald-700">Imported {importResult.importedCount} invoice(s).</p>
            {importResult.flagged.length > 0 && (
              <p className="text-amber-700">
                Flagged for review (possible duplicates): {importResult.flagged.map((f) => f.reason).join("; ")}
              </p>
            )}
            {importResult.failed.length > 0 && (
              <p className="text-red-700">
                Failed rows: {importResult.failed.map((f) => `row ${f.row}: ${f.errors.join(", ")}`).join(" | ")}
              </p>
            )}
          </div>
        )}
      </Card>

      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="py-2 px-4">Invoice</th>
              <th className="py-2 px-4">Customer</th>
              <th className="py-2 px-4">Due date</th>
              <th className="py-2 px-4">Outstanding</th>
              <th className="py-2 px-4">Financial</th>
              <th className="py-2 px-4">Operational</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="py-2 px-4">
                  <Link to={`/invoices/${inv.id}`} className="text-violet-700 font-medium">
                    {inv.invoice_number}
                  </Link>
                </td>
                <td className="py-2 px-4">
                  <Link to={`/customers/${inv.customer_id}`} className="hover:underline">
                    {inv.customer_name}
                  </Link>
                </td>
                <td className="py-2 px-4">{fmtDate(inv.due_date)}</td>
                <td className="py-2 px-4">{money(inv.outstanding_amount, inv.currency)}</td>
                <td className="py-2 px-4">
                  <Badge color={stateColor(inv.financial_state)}>{inv.financial_state}</Badge>
                </td>
                <td className="py-2 px-4">
                  <Badge>{inv.operational_state}</Badge>
                </td>
              </tr>
            ))}
            {invoices.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-400">
                  No invoices yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
