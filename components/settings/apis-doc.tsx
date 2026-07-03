import { API_CATALOG, type ApiAccess } from "@/lib/api-catalog";

const ACCESS: Record<ApiAccess, { label: string; cls: string }> = {
  agent: { label: "Agent", cls: "chip--valid" },
  admin: { label: "Admin", cls: "chip--new" },
  session: { label: "You", cls: "chip--processing" },
  public: { label: "Public", cls: "chip--new" },
};

export function ApisDoc() {
  return (
    <>
      <div className="settings-head">
        <h2>APIs</h2>
        <p>
          Every HTTP endpoint. An <strong>AI Agent</strong> authenticates with{" "}
          <code>Authorization: Bearer &lt;key&gt;</code> (mint keys under AI Agents) and may call anything marked{" "}
          <span className="chip chip--valid">Agent</span>. This same reference is served at{" "}
          <code>GET /api/docs</code>, so an agent can fetch it directly.
        </p>
      </div>

      {API_CATALOG.map((group) => (
        <div className="api-group" key={group.title}>
          <div className="eyebrow">{group.title}</div>
          <div className="doc-list">
            {group.endpoints.map((e) => (
              <div className="api-row" key={e.method + e.path}>
                <span className="api-method">{e.method}</span>
                <code className="api-path">{e.path}</code>
                <span className={`chip ${ACCESS[e.access].cls}`}>{ACCESS[e.access].label}</span>
                <span className="api-desc">{e.desc}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
