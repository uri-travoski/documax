export async function approveDocuments(publicIds: string[]) {
  try {
    const response = await fetch("/api/documents/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicIds }),
    });
    if (response.ok && (await response.json()).approved === publicIds.length) {
      window.alert(publicIds.length === 1 ? "Document approved and saved." : "Documents approved and saved.");
      return true;
    }
  } catch {
    // A lost response can mean the write succeeded. Avoid claiming either way.
  }
  window.alert("Could not confirm approval for every document. Check the Inbox before retrying.");
  return false;
}
