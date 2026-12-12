// Edition 10 · Shared formatting for every document, report, receipt and export.
// One place decides how money, dates, percentages and amounts-in-words look, so the screen, the PDF, the Excel file
// and the CSV always agree. Pure JavaScript: runs in Node and in the browser.

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Indian digit grouping: 1234567 → "12,34,567". */
export function groupIN(n) {
  const neg = n < 0; const s = String(Math.abs(Math.trunc(n)));
  const last3 = s.slice(-3); const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (neg ? '−' : '') + (rest ? rest + ',' + last3 : last3);
}
/** Paise → "₹12,34,567" (or "₹12,34,567.50" when there are paise). */
export function money(paise, { symbol = '₹', decimals = 'auto' } = {}) {
  if (paise == null || Number.isNaN(paise)) return '—';
  const neg = paise < 0; const p = Math.abs(Math.round(paise)); const r = Math.floor(p / 100), ps = p % 100;
  const frac = decimals === 2 || (decimals === 'auto' && ps) ? '.' + String(ps).padStart(2, '0') : '';
  return (neg ? '−' : '') + symbol + groupIN(r) + frac;
}
export const isoDate = iso => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso);
/** "2026-11-17" → "17 Nov 2026". */
export function dateText(iso) { if (!isoDate(iso)) return String(iso ?? '—'); const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; }
/** ISO timestamp → "17 Nov 2026, 10:20 am IST". */
export function stampText(iso, tz = 'Asia/Kolkata') {
  if (!iso) return '—';
  const d = new Date(iso); const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod ?? '').toLowerCase()} ${tz === 'Asia/Kolkata' ? 'IST' : tz === 'Africa/Lagos' ? 'WAT' : ''}`.trim();
}

// ── Amount in words (Indian system: thousand, lakh, crore) ──────────────────────────────────────────────────────
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
const three = n => [n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' : '', n % 100 ? two(n % 100) : ''].filter(Boolean).join(' ');
export function numberWords(n) {
  n = Math.floor(Math.abs(n)); if (!n) return 'Zero';
  const crore = Math.floor(n / 1e7), lakh = Math.floor(n / 1e5) % 100, thou = Math.floor(n / 1000) % 100, rest = n % 1000;
  return [crore ? numberWords(crore) + ' Crore' : '', lakh ? two(lakh) + ' Lakh' : '', thou ? two(thou) + ' Thousand' : '', rest ? three(rest) : ''].filter(Boolean).join(' ');
}
/** 255050 paise → "Rupees Two Thousand Five Hundred Fifty and Fifty Paise Only". */
export function amountWords(paise, { currency = 'Rupees', sub = 'Paise' } = {}) {
  const p = Math.abs(Math.round(paise ?? 0)); const r = Math.floor(p / 100), ps = p % 100;
  return `${currency} ${numberWords(r)}${ps ? ` and ${two(ps)} ${sub}` : ''} Only`;
}

// ── Typed cells ─────────────────────────────────────────────────────────────────────────────────────────────────
// Column types: text · money (paise) · int · number · pct · date (ISO). Stored raw; formatted only when shown.
export const EMPTY = v => v == null || v === '' || v === '—' || v === '-';
const MONEY_RE = /^([−-])?\s?₹\s?([\d,]+)(?:\.(\d{1,2}))?$/;
const DMY_RE = /^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{4})$/;
/** Read a display value ("₹12,500", "26%", "3 Nov 2026", 14) into { type, value }. */
export function parseCell(v) {
  if (EMPTY(v)) return { type: null, value: null };
  if (typeof v === 'number') return { type: Number.isInteger(v) ? 'int' : 'number', value: v };
  if (typeof v === 'boolean') return { type: 'text', value: v ? 'yes' : 'no' };
  const s = String(v).trim(); let m;
  if ((m = s.match(MONEY_RE))) return { type: 'money', value: (m[1] ? -1 : 1) * (Number(m[2].replace(/,/g, '')) * 100 + Number((m[3] ?? '').padEnd(2, '0') || 0)) };
  if ((m = s.match(/^(-?\d+(?:\.\d+)?)\s?%$/))) return { type: 'pct', value: Number(m[1]) };
  if (/^-?\d+$/.test(s) && s.length < 13 && !/^0\d/.test(s)) return { type: 'int', value: Number(s) };
  if (/^-?\d+\.\d+$/.test(s)) return { type: 'number', value: Number(s) };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { type: 'date', value: s };
  if ((m = s.match(DMY_RE))) return { type: 'date', value: `${m[3]}-${String(MON.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` };
  return { type: 'text', value: s };
}
/** Format a raw typed value for people. */
export function fmt(value, type, { pdf = false } = {}) {
  if (value == null || value === '') return type === 'text' || !type ? '' : '—';
  switch (type) {
    case 'money': return money(value, { symbol: pdf ? 'Rs. ' : '₹' });
    case 'int': return groupIN(value);
    case 'number': return Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'pct': return `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
    case 'date': return dateText(value);
    default: return String(value);
  }
}
export const RIGHT = new Set(['money', 'int', 'number', 'pct']);
export const label = k => String(k).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
