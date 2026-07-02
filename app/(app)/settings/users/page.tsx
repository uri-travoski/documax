import { redirect } from "next/navigation";
import { UsersSettings } from "@/components/settings/users-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Users — DocuMax" };

export default async function UsersPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/taxonomy");
  return <UsersSettings selfPublicId={user.publicId} />;
}
