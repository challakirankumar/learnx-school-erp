"use client";
// Signed-out view: the school's public website (Home, About, Admissions, Contact, Gallery,
// News) with the Portal Login and parent registration pages — see public-site.tsx.
import { PublicSite } from "./public-site";

export { DEMO } from "./public-site";

export function LoginView() {
  return <PublicSite />;
}
