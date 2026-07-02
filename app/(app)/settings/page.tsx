import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";

export default async function SettingsIndex() {
  const user = await requireUser();
  redirect(user.role === "admin" ? "/settings/ai" : "/settings/taxonomy");
}
