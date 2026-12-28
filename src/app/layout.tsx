import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ClerkProvider } from "@clerk/nextjs";

// Clerk (clerk.com) guards the parent alert links delivered over SMS/email.
// Active only when BOTH keys are provisioned in .env — otherwise the app renders
// exactly as before (zero impact on the ERP or the public site).
const CLERK_ON =
  (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "").startsWith("pk_") &&
  (process.env.CLERK_SECRET_KEY || "").startsWith("sk_");

// Inter — the reference design's typeface (geometric sans, high x-height, flat terminals).
// Served locally (variable font file) instead of next/font/google: the deployment
// sandbox has no egress to fonts.gstatic.com, which broke every page with a
// module-not-found on the Google Fonts resolver. Same typeface, zero visual change.
const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-app-sans",
  display: "swap",
});

// Outfit — headings on the public school website (matches the original platform).
const outfit = localFont({
  src: "./fonts/outfit-latin-wght-normal.woff2",
  weight: "400 800",
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LearnX — Silver Oak High School",
  description: "Complete school ERP: admissions, academics, LMS, staff, finance, communication, AI center and reports.",
  icons: {
    // ?v=origx2 — versioned URLs force browsers to drop any stale cached
    // favicon and re-fetch the current original-x artwork.
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const body = (
    <body className={`${inter.className} ${outfit.variable} font-sans antialiased bg-background text-foreground`}>
      {children}
      <Toaster />
    </body>
  );
  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      {CLERK_ON ? <ClerkProvider>{body}</ClerkProvider> : body}
    </html>
  );
}
