import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/require-staff";
import { sectionsFor, settingsHref } from "@/lib/admin/settings";

export default async function SettingsIndex() {
  const profile = await requireStaff();
  redirect(settingsHref(sectionsFor(profile.role)[0].slug));
}
