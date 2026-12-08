"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="adm-btn adm-btn-primary print:hidden"><Printer size={16} /> Imprimir</button>;
}
