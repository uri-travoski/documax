// Single source of truth for the API reference: rendered on Settings > APIs
// and served as JSON at GET /api/docs (so an AI Agent can fetch it too).
export type ApiAccess = "agent" | "admin" | "session" | "public";
export type ApiEndpoint = { method: string; path: string; desc: string; access: ApiAccess };
export type ApiGroup = { title: string; endpoints: ApiEndpoint[] };

export const API_CATALOG: ApiGroup[] = [
  {
    title: "Documents — usable by an AI Agent",
    endpoints: [
      { method: "POST", path: "/api/documents", desc: "Upload one or more files (multipart field 'files'). Deduped by content.", access: "agent" },
      { method: "GET", path: "/api/documents/{id}", desc: "Fetch a document's details.", access: "agent" },
      { method: "PATCH", path: "/api/documents/{id}", desc: "Edit metadata: name, type, categories, users, vendor, dates, amount, tags.", access: "agent" },
      { method: "POST", path: "/api/documents/approve", desc: "Approve documents into the library. Body { publicIds: [...] }.", access: "agent" },
      { method: "POST", path: "/api/documents/reprocess", desc: "Re-run extraction, AI classification and rules. Body { publicIds: [...] }.", access: "agent" },
      { method: "POST", path: "/api/documents/{id}/retry", desc: "Retry a failed document.", access: "agent" },
      { method: "GET", path: "/api/documents/export?types=&categories=&users=&vendor=&amountMin=&amountMax=&dateFrom=&dateTo=", desc: "Download the filtered library as CSV — every matching row across all pages, not just one page. Query params match the list filters.", access: "agent" },
      { method: "DELETE", path: "/api/documents/{id}", desc: "Delete a document and its file.", access: "admin" },
      { method: "POST", path: "/api/documents/delete", desc: "Bulk delete. Body { publicIds: [...] }.", access: "admin" },
    ],
  },
  {
    title: "Search, taxonomy & status — usable by an AI Agent",
    endpoints: [
      { method: "GET", path: "/api/search?q=", desc: "Full-text and semantic search across documents.", access: "agent" },
      { method: "GET", path: "/api/vendors?q=", desc: "Distinct vendor names for autocomplete.", access: "agent" },
      { method: "GET", path: "/api/taxonomy/{kind}", desc: "List entries; kind = types | categories | tags | users.", access: "agent" },
      { method: "POST", path: "/api/taxonomy/{kind}", desc: "Create a taxonomy entry. Body { name }.", access: "agent" },
      { method: "DELETE", path: "/api/taxonomy/{kind}", desc: "Delete a taxonomy entry. Body { name }.", access: "agent" },
      { method: "GET", path: "/api/pulse", desc: "Lightweight change signal used for live list updates.", access: "agent" },
      { method: "GET", path: "/api/me", desc: "The current principal (user or api_user).", access: "agent" },
      { method: "GET", path: "/api/docs", desc: "This API reference as JSON.", access: "agent" },
    ],
  },
  {
    title: "Account & auth",
    endpoints: [
      { method: "PATCH", path: "/api/account", desc: "Change your own password (session users only).", access: "session" },
      { method: "POST", path: "/api/auth/login", desc: "Log in with email + password; sets the session cookie.", access: "public" },
      { method: "POST", path: "/api/auth/logout", desc: "Log out.", access: "public" },
      { method: "POST", path: "/api/webhooks/telegram", desc: "Telegram bot webhook (guarded by a secret token).", access: "public" },
    ],
  },
  {
    title: "Admin only — settings & users",
    endpoints: [
      { method: "GET · POST", path: "/api/api-keys", desc: "List and create AI Agent keys.", access: "admin" },
      { method: "DELETE", path: "/api/api-keys/{id}", desc: "Revoke an AI Agent key.", access: "admin" },
      { method: "GET · POST", path: "/api/users", desc: "List and create users.", access: "admin" },
      { method: "PATCH · DELETE", path: "/api/users/{id}", desc: "Change role, set password, or delete a user.", access: "admin" },
      { method: "GET · POST", path: "/api/settings/rules", desc: "List and create automation rules (+ /{id}, /reorder).", access: "admin" },
      { method: "GET · PUT", path: "/api/settings/{section}", desc: "AI providers, mail, telegram, storage, general settings.", access: "admin" },
    ],
  },
];
