import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Dashboard } from "./pages/Dashboard";
import { BusinessSetup } from "./pages/BusinessSetup";
import { Invoices } from "./pages/Invoices";
import { InvoiceDetail } from "./pages/InvoiceDetail";
import { CustomerDetail } from "./pages/CustomerDetail";
import { Calls } from "./pages/Calls";
import { CallDetail } from "./pages/CallDetail";
import { NeedsAttention } from "./pages/NeedsAttention";
import { Payments } from "./pages/Payments";
import { Checkout } from "./pages/Checkout";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/pay/:token" element={<Checkout />} />
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/setup" element={<BusinessSetup />} />
          <Route path="/invoices" element={<Invoices />} />
          <Route path="/invoices/:id" element={<InvoiceDetail />} />
          <Route path="/customers/:id" element={<CustomerDetail />} />
          <Route path="/calls" element={<Calls />} />
          <Route path="/calls/:id" element={<CallDetail />} />
          <Route path="/needs-attention" element={<NeedsAttention />} />
          <Route path="/payments" element={<Payments />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
