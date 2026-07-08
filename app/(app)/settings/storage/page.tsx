import { MoveFiles } from "@/components/settings/move-files";
import { StorageSettings } from "@/components/settings/storage-settings";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata = { title: "Storage — DocuMax" };

export default async function StoragePage() {
  await requireAdmin();
  return (
    <>
      <StorageSettings />
      <MoveFiles />
    </>
  );
}
