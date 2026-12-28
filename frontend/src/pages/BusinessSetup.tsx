import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Card, Button } from "../components/Card";

interface Business {
  id: string;
  name: string;
  collection_identity: string;
  test_contact_email: string | null;
}

export function BusinessSetup() {
  const [form, setForm] = useState({ name: "", collection_identity: "", test_contact_email: "" });
  const [saved, setSaved] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api.get<Business | null>("/business").then((b) => {
      if (b) setForm({ name: b.name, collection_identity: b.collection_identity, test_contact_email: b.test_contact_email || "" });
    });
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post("/business", form);
    setSaved(true);
    setTimeout(() => navigate("/"), 600);
  };

  return (
    <Card className="max-w-lg mx-auto">
      <h1 className="text-lg font-semibold mb-1">Business Setup</h1>
      <p className="text-sm text-slate-500 mb-4">
        Single-business demo. The collection identity is the name the AI agent introduces itself on behalf of.
      </p>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Business name</label>
          <input
            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Collection identity (spoken name)</label>
          <input
            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
            value={form.collection_identity}
            onChange={(e) => setForm({ ...form, collection_identity: e.target.value })}
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Test contact email (for demo notifications)</label>
          <input
            type="email"
            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
            value={form.test_contact_email}
            onChange={(e) => setForm({ ...form, test_contact_email: e.target.value })}
          />
        </div>
        <Button type="submit">{saved ? "Saved ✓" : "Save & continue"}</Button>
      </form>
    </Card>
  );
}
