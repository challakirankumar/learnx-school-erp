"use client";
import * as React from "react";
import { IndianRupee, DollarSign, Euro, PoundSterling, Banknote, type LucideIcon } from "lucide-react";
import { useRegional, CUR_CODE } from "@/lib/school/locale";

/** Money icon that follows the school currency set in School settings. */
function CurrencyIconImpl(props: any) {
  useRegional(s => s.version);
  const c = CUR_CODE(); const I = c === "INR" ? IndianRupee : c === "USD" || c === "SGD" ? DollarSign : c === "EUR" ? Euro : c === "GBP" ? PoundSterling : Banknote;
  return <I {...props} />;
}
export const CurrencyIcon = CurrencyIconImpl as unknown as LucideIcon;
