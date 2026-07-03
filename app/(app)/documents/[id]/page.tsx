import {
  CaretLeft,
  CheckCircle,
  Circle,
  CircleNotch,
  MinusCircle,
  WarningCircle,
} from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApproveButton, DeleteButton, ReprocessButton } from "@/components/detail-actions";
import { FilePreview } from "@/components/file-preview";
import { MetaCard } from "@/components/meta-card";
import { requireUser } from "@/lib/auth/guards";
import { loadDocDetail, listCategories, listOwners, type Stage } from "@/lib/documents/detail";
import { amountLabelFor, listDocumentTypes } from "@/lib/documents/list";
import { findSimilar } from "@/lib/search";

export const metadata = { title: "Document — DocuMax" };

function StageIcon({ state }: { state: Stage["state"] }) {
  if (state === "done") return <CheckCircle size={18} weight="fill" />;
  if (state === "failed") return <WarningCircle size={18} weight="fill" />;
  if (state === "current") return <CircleNotch size={18} />;
  if (state === "skipped") return <MinusCircle size={18} />;
  return <Circle size={18} />;
}

export default async function DocumentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const doc = await loadDocDetail(id);
  if (!doc) notFound();
  const [types, categories, owners, similar] = await Promise.all([
    listDocumentTypes(),
    listCategories(),
    listOwners(),
    findSimilar(id, 5),
  ]);

  return (
    <div className="docdetail">
      <div className="mb-4 flex items-center gap-3">
        <Link className="btn btn--ghost btn--sm" href={doc.reviewed ? "/documents" : "/inbox"}>
          <CaretLeft size={14} />
          Back
        </Link>
        <h1 className="min-w-0 truncate font-display text-lg font-semibold text-ink">
          {doc.title}
          {amountLabelFor(doc.amount, doc.currency) && (
            <span className="text-ink-secondary"> ({amountLabelFor(doc.amount, doc.currency)})</span>
          )}
        </h1>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {doc.reviewed ? (
            <span className="chip chip--valid">{doc.reviewedLabel}</span>
          ) : (
            <ApproveButton publicId={doc.publicId} />
          )}
          <ReprocessButton publicId={doc.publicId} />
          {user.role === "admin" && <DeleteButton publicId={doc.publicId} />}
        </span>
      </div>

      <div className="mb-6">
        <MetaCard doc={doc} types={types} categories={categories} owners={owners} />
      </div>

      <div className="detail-grid">
        <div className="flex flex-col gap-6">
          <FilePreview
            fileUrl={doc.fileUrl}
            title={doc.title}
            filename={doc.originalFilename}
            sizeLabel={doc.sizeLabel}
            previewKind={doc.previewKind}
            ext={doc.sourceExt}
          />

          {doc.aiSummary && (
            <div className="card card--pad">
              <div className="section-title"><span className="eyebrow">AI summary</span></div>
              <p className="text-ink-secondary">{doc.aiSummary}</p>
            </div>
          )}

          {doc.extractedText ? (
            <div className="card card--pad">
              <div className="section-title"><span className="eyebrow">Extracted text</span></div>
              <pre className="extracted">{doc.extractedText}</pre>
            </div>
          ) : (
            <div className="card card--pad text-sm text-ink-muted">No text extracted from this document yet.</div>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="card card--pad">
            <div className="section-title">
              <span className="eyebrow">Pipeline</span>
            </div>
            <div className="pipeline">
              {doc.stages.map((stage) => (
                <div className={`stage stage--${stage.state}`} key={stage.title}>
                  <span className="stage-icon"><StageIcon state={stage.state} /></span>
                  <span className="stage-body">
                    <span className="stage-title">{stage.title}</span>
                    {stage.note && <span className="stage-note">{stage.note}</span>}
                    {stage.error && <span className="stage-error">{stage.error}</span>}
                  </span>
                  {stage.time && <span className="stage-time">{stage.time}</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="card card--pad">
            <div className="section-title"><span className="eyebrow">Provenance</span></div>
            {doc.events.map((e, i) => {
              const source = e.channel === "web" ? "Upload" : e.channel === "email" ? "Email" : e.channel === "telegram" ? "Telegram" : e.channel;
              return (
                <div className="field-row" key={i}>
                  <span className="field-key">{source}</span>
                  <span className="field-val">
                    {e.who ? <>by {e.who}</> : <span className="text-ink-muted">—</span>}
                    {e.subject && <span className="text-ink-muted"> — {e.subject}</span>}
                    {e.ip && <span className="ml-2 font-mono text-sm text-ink-muted">{e.ip}</span>}
                  </span>
                  <span className="stage-time">{e.time}</span>
                </div>
              );
            })}
            {doc.providers.classify && (
              <div className="field-row">
                <span className="field-key">Classified by</span>
                <span className="field-val">
                  {doc.providers.classify}
                  {doc.aiConfidence != null && (
                    <span className="ml-2 font-mono text-sm text-ink-muted">confidence {doc.aiConfidence}</span>
                  )}
                </span>
              </div>
            )}
            {doc.providers.vision && (
              <div className="field-row">
                <span className="field-key">Read by (vision)</span>
                <span className="field-val">{doc.providers.vision}</span>
              </div>
            )}
          </div>

          {similar.length > 0 && (
            <div className="card card--pad">
              <div className="section-title"><span className="eyebrow">Similar documents</span></div>
              <div className="flex flex-col">
                {similar.map((s) => (
                  <Link
                    key={s.publicId}
                    className="field-row items-center hover:underline"
                    href={`/documents/${s.publicId}`}
                  >
                    <span className="field-key font-mono uppercase">{s.ext ?? "file"}</span>
                    <span className="field-val">{s.title}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
