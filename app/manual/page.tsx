export default function ManualPage() {
  return (
    <article className="manual-doc">
      <header className="manual-hero">
        <h1>DocuMax user manual</h1>
        <p>
          DocuMax is a personal, self-hosted document manager. You send documents in from anywhere, an AI reads and
          files them, you glance over its work and approve, and everything becomes searchable and watched for expiry.
          This manual walks every page, the full document lifecycle, and how to set each part up.
        </p>
      </header>

      {/* ───────────────────────── OVERVIEW ───────────────────────── */}
      <section id="overview">
        <h2>What DocuMax is</h2>
        <p>
          Think of DocuMax as a smart filing cabinet for one person or one household. Its job is to take the messy
          stream of paperwork in your life — receipts, bills, passports, insurance, warranties — and turn it into a
          tidy, searchable library that reminds you before anything expires.
        </p>
        <p>The shape of the app follows the life of a document:</p>
        <ol>
          <li><strong>In</strong> — a file arrives by upload, email, or Telegram.</li>
          <li><strong>Understood</strong> — the AI extracts the text and suggests types, categories, a vendor, dates and amount.</li>
          <li><strong>Automated</strong> — your rules tidy and tag it automatically.</li>
          <li><strong>Reviewed</strong> — you approve it (or fix the AI first) from the Inbox.</li>
          <li><strong>Kept</strong> — it lives in your library, fully searchable, and is watched for expiry.</li>
        </ol>
        <div className="manual-note">
          <strong>One household, one library.</strong> Everyone signed in sees the same documents and the same settings.
          The first person to sign up is the administrator; everyone else is a regular user. There are no separate
          workspaces to juggle. (If the operator set a <code>SETUP_TOKEN</code>, that first sign-up asks for it — so a
          freshly exposed instance can&apos;t be claimed by a stranger before you register.)
        </div>
      </section>

      {/* ───────────────────────── THE PAGES ───────────────────────── */}
      <section id="inbox">
        <h2>Inbox</h2>
        <p>
          The Inbox is your review queue — every document that has arrived but hasn&apos;t been approved yet. This is the
          one page you visit daily. New arrivals appear here on their own (the list refreshes live), tick from
          <em> Processing</em> to <em>Processed</em> as the AI finishes, and wait for your nod.
        </p>
        <p>Each row shows, left to right:</p>
        <ul>
          <li>a colour-coded file-type icon;</li>
          <li>the document name (with the amount beside it when there is one, e.g. <em>Electricity Bill – June ($212.40)</em>);</li>
          <li>its document type and categories as small chips, then how it arrived (Upload, Email, Telegram);</li>
          <li>the document date;</li>
          <li>a status word and, only in the Inbox, an <strong>AI-confidence</strong> pill — how sure the AI was. A low number is your cue to look closely before approving.</li>
        </ul>
        <p>
          Select one or more rows to <strong>Approve</strong>, <strong>Reprocess</strong>, or <strong>Delete</strong> them
          together. Approving moves a document into your library; nothing leaves the Inbox until you say so.
        </p>
        <p>
          A busy Inbox is split into pages of 100; a numbered pager sits at the foot of the list and the count shows how
          many are waiting to review in total.
        </p>
      </section>

      <section id="library">
        <h2>All Documents</h2>
        <p>
          Your approved library — everything you&apos;ve kept. Use the <strong>filter</strong> button beside the search box to
          slide open a panel that narrows the list by date range, users, document types, categories, an amount range, and
          vendor. Filters combine, so &quot;Medical documents for Maya between March and June&quot; is a few clicks.
        </p>
        <p>Here the right-hand column shows the document date and, when set, the expiry date; the AI-confidence pill is hidden (it only matters while reviewing).</p>
        <p>
          <strong>Pages.</strong> A large library is split into pages of 100, with a numbered pager at the foot of the
          list. The count reads <em>&quot;Showing 1–100 of 340 matching filters&quot;</em>, so you always know the true size of
          what you filtered, not just what fits on screen. Moving between pages keeps your filters. (The Inbox and
          Expiring&nbsp;Soon lists page the same way.)
        </p>
        <p>
          <strong>Export to CSV.</strong> Whenever a filter is active, an <strong>Export&nbsp;CSV</strong> button appears
          next to the count. It downloads <em>every</em> matching document — the whole filtered set across all pages, not
          just the page you&apos;re looking at — as a spreadsheet with one row each: name, type, categories, users, vendor,
          document and expiry dates, amount, currency, channel, status, and id. So filtering to &quot;Receipts in 2025&quot; and
          exporting gives you all of them, even if that runs to hundreds. The same export is available to an AI Agent over
          the API at <code>GET /api/documents/export</code> with the same filter parameters.
        </p>
      </section>

      <section id="expiring">
        <h2>Expiring Soon</h2>
        <p>
          A focused list of approved documents whose expiry date falls within the next <strong>60 days</strong>, most urgent
          first. It&apos;s the page to skim when you want to know &quot;what do I need to renew?&quot; Reminders go out by email and
          Telegram regardless of whether you visit. Like the other lists, it paginates at 100 per page.
        </p>
      </section>

      <section id="search">
        <h2>Search</h2>
        <p>
          The search box (and the <span className="manual-kbd">Ctrl/⌘ K</span> command palette) searches across your
          documents two ways at once: plain keyword matching on names and text, and <strong>semantic</strong> matching using
          embeddings — so a search for &quot;car insurance&quot; can surface a policy that never uses those exact words. Semantic
          results require an embeddings provider to be configured (see <a href="#embeddings">Embeddings &amp; search</a>).
        </p>
      </section>

      <section id="detail">
        <h2>A document&apos;s page</h2>
        <p>Open any row to see everything about that document:</p>
        <ul>
          <li><strong>File</strong> — a <em>Preview</em> button (opens the file in a viewer) and a <em>Download</em> button.</li>
          <li><strong>AI summary</strong> and the full <strong>extracted text</strong>, for easy reading.</li>
          <li><strong>Details</strong> you can edit — name, types, categories, document users, vendor, dates, amount, tags (types, categories and users can each hold several).</li>
          <li><strong>Pipeline</strong> — a timeline of every processing step (received → stored → text extracted → classified → rules → embedded → approved), so you can see exactly what happened and where anything failed.</li>
          <li><strong>Provenance</strong> — how it arrived, who/what sent it, and which AI provider classified it.</li>
          <li><strong>Similar documents</strong> — near matches by meaning.</li>
        </ul>
        <p>
          At the top right sit <strong>Approve</strong>, <strong>Reprocess</strong> and <strong>Delete</strong>. Reprocess
          re-runs the whole pipeline (useful after you change a rule or provider); Delete is admin-only.
        </p>
      </section>

      <section id="settings-tour">
        <h2>Settings</h2>
        <p>
          Settings is where the administrator sets the app up: AI providers, Mail, Telegram, Storage, Taxonomy, Rules,
          Users, AI Agents, APIs, and Preferences. It is <strong>admin-only</strong> — regular users never see it, because in a
          household app one person owns the configuration and everyone else just uses it. Each section is covered under
          <a href="#ai-setup"> Setting up</a>.
        </p>
      </section>

      {/* ───────────────────────── FLOW ───────────────────────── */}
      <section id="ingest">
        <h2>Getting documents in</h2>
        <p>Three roads lead into the Inbox, and all of them pass through the same front door, so behaviour is identical:</p>
        <ul>
          <li><strong>In-app upload</strong> — the Upload button (or drag-and-drop). Any format is accepted; an uploaded file is a deliberate act, so it is never filtered out.</li>
          <li><strong>Email</strong> — forward or send mail to your ingest mailbox. DocuMax polls that mailbox, and every attachment becomes a document. The sender and subject are recorded as provenance.</li>
          <li><strong>Telegram</strong> — send a file to your bot. Only senders you&apos;ve allow-listed are accepted.</li>
        </ul>
        <div className="manual-note">
          <strong>A junk filter guards the automatic channels.</strong> Email and Telegram can carry noise — calendar
          invites (<code>.ics</code>), contact cards (<code>.vcf</code>), tiny signature images — so very small files and a
          short blocklist of extensions are skipped. In-app uploads bypass this entirely.
        </div>
      </section>

      <section id="dedup">
        <h2>Deduplication — the same document is never filed twice</h2>
        <p>DocuMax stops duplicates at two levels, so re-sending something is always safe.</p>
        <h3>Exact copies (byte-for-byte)</h3>
        <p>
          The moment a file arrives — from any channel — its bytes are hashed (SHA-256). That hash is unique across the
          library. If it already exists, no second document is created; DocuMax simply notes that the file arrived again
          (adding to its provenance) and moves on. Forward the same PDF three times and you still have one document.
        </p>
        <h3>The same document as different bytes</h3>
        <p>
          Often the &quot;same&quot; document arrives as <em>different</em> bytes — a PDF re-exported by another app (new
          timestamp), a receipt photographed twice, an emailed original versus a re-scan. Byte-hashing can&apos;t catch those,
          so after the text is extracted DocuMax also hashes the <strong>normalized text</strong> (whitespace and case
          folded away). If that matches an earlier document, the new arrival is merged into it — its provenance is moved
          onto the original and the duplicate copy is removed. Documents with very little text (under 64 characters) are
          left alone, so near-blank pages can&apos;t collide by accident.
        </p>
      </section>

      <section id="ai">
        <h2>AI processing — how a document is read and understood</h2>
        <p>Once a file is stored, two AI steps run.</p>
        <h3>1. Extraction (getting the words out)</h3>
        <p>
          Text-native formats (PDF with a text layer, Word, plain text, and so on) are read directly. Images and scanned
          PDFs have no text layer, so they&apos;re sent to a <strong>vision</strong> model that transcribes what it sees. The
          result is the document&apos;s extracted text — the raw material for everything that follows.
        </p>
        <h3>2. Classification (making sense of it)</h3>
        <p>
          The extracted text (plus context like the filename and sender) goes to a <strong>chat</strong> model that returns
          structured suggestions: a document type, one or more categories, a vendor, the document date and any expiry
          date, an amount and currency, tags, a short summary, and a <strong>confidence</strong> score.
        </p>
        <div className="manual-note">
          <strong>Providers, priority and failover.</strong> You can add several AI providers (see
          <a href="#ai-setup"> AI providers</a>). DocuMax tries them in priority order and fails over to the next if one is
          rate-limited or down. Extraction-less documents still get suggestions from their filename and sender — the
          product rule is <em>never reject a document</em>.
        </div>
        <p>
          When confidence is low (below 70), that&apos;s the AI telling you it&apos;s unsure — the Inbox shows it on the
          confidence pill so you know which documents deserve a second look before approving.
        </p>
      </section>

      <section id="embeddings">
        <h2>Embeddings &amp; search — and when to re-embed</h2>
        <p>
          After extraction, the text is turned into an <strong>embedding</strong>: a long list of numbers that captures its
          meaning. Embeddings are stored in the database (pgvector) and are what make <em>semantic</em> search and the
          &quot;similar documents&quot; list possible — matching by meaning, not just keywords.
        </p>
        <p>
          Embeddings are produced by a dedicated embeddings provider, which is often a <em>separate</em> API key from your
          chat/vision provider. Without one, keyword search still works; semantic search and similarity do not.
        </p>
        <h3>Why and when to re-embed</h3>
        <p>
          Every embedding must come from the <em>same</em> model to be comparable — numbers from two different models
          can&apos;t be measured against each other. So re-embed your whole library when:
        </p>
        <ul>
          <li>you switch embeddings provider or model (the old vectors no longer match the new ones);</li>
          <li>a document&apos;s extracted text changed (for example after a Reprocess).</li>
        </ul>
        <p>
          Reprocessing a single document re-embeds it automatically. To re-embed everything after a model change, use the
          re-embed action in Settings.
        </p>
      </section>

      <section id="rules-flow">
        <h2>Rules — automatic tidying, run twice</h2>
        <p>
          Rules run automatically <strong>after</strong> the AI has finished, while the document is still in the Inbox
          waiting for you. A rule is a simple <em>when… then…</em>: when conditions match, apply some actions —
          set the type, add categories or tags, assign a user, set the vendor, or set an expiry date.
        </p>
        <div className="manual-note">
          <strong>Why rules run twice.</strong> The rule set is evaluated top to bottom, then evaluated a second time — with
          no AI involved on the second pass. This lets rules build on each other: a rule that sets a vendor on the first
          pass can trigger a different rule that matches on that vendor on the second pass. Two passes is the sweet spot —
          enough for one rule to feed another, without looping forever.
        </div>
        <p>
          Full details, operators, conflict handling and worked examples are in <a href="#rules-deep">Rules in depth</a>.
        </p>
      </section>

      <section id="review">
        <h2>Review &amp; approve</h2>
        <p>
          Nothing enters your library automatically — you are the last check on the AI. From the Inbox (or a document&apos;s
          page) you glance at what the AI proposed, fix anything that&apos;s off, and <strong>Approve</strong>. Approving is
          what moves a document out of the Inbox and into <em>All Documents</em>. You can approve one at a time or select a
          batch. Every action that changes or removes documents asks for a quick confirmation first.
        </p>
      </section>

      <section id="expiry">
        <h2>Expiry — receipts, passports and everything with a shelf life</h2>
        <p>
          Many documents matter until a date and then stop: a passport expires, a warranty runs out, an insurance policy
          lapses. DocuMax tracks an <strong>expiry date</strong> per document. It can be filled three ways: extracted by
          the AI, set by a rule, or typed in by you.
        </p>
        <ul>
          <li>
            <strong>Passport → its printed expiry.</strong> The AI reads the expiry date off the document; the built-in
            &quot;Passports → Identity&quot; rule also files it as an Identity document and tags it.
          </li>
          <li>
            <strong>Receipt with a warranty → purchase date + the warranty length.</strong> The built-in &quot;Warranty
            receipts&quot; rule sets expiry to the document&apos;s own date plus one year. Rule-set expiries always count from the
            document&apos;s date (falling back to today if it has none), which is what you want for a warranty that starts on
            the day of purchase.
          </li>
        </ul>
        <p>Documents with an expiry in the next 60 days appear on <a href="#expiring">Expiring Soon</a>.</p>
      </section>

      <section id="reminders">
        <h2>Reminders</h2>
        <p>
          DocuMax nudges you before things expire, by <strong>email and Telegram</strong>. Reminders fire at a set of
          horizons — by default 90, 60, 30, 14 and 7 days before the expiry date — and the tightest horizon that still
          covers the days remaining is the one that sends, so you get timely warnings without a flood. The horizons are
          configurable in <a href="#prefs-setup">Preferences</a>.
        </p>
      </section>

      <section id="archive">
        <h2>Archiving — keeping the library uncluttered</h2>
        <p>
          Old documents shouldn&apos;t crowd your active library. DocuMax can archive automatically:
        </p>
        <ul>
          <li><strong>Expired documents</strong> move to <em>Archived</em> a day after they expire (if enabled).</li>
          <li><strong>Old receipts</strong> archive once they&apos;re older than a number of years you choose.</li>
        </ul>
        <p>
          Archived documents aren&apos;t deleted — they&apos;re out of the way but still searchable. Both behaviours are toggled and
          tuned in <a href="#prefs-setup">Preferences</a>.
        </p>
      </section>

      {/* ───────────────────────── SETUP ───────────────────────── */}
      <section id="ai-setup">
        <h2>Setting up · AI providers</h2>
        <p>
          <strong>Why:</strong> the AI is what reads and files your documents. Without at least one chat provider, nothing
          gets classified.
        </p>
        <p>
          <strong>How:</strong> under <em>Settings → AI Setup</em>, add a provider with its OpenAI-compatible base URL, API
          key, and model name. You can add several and give each a priority — DocuMax tries them in order and fails over
          when one is unavailable. Mark a provider as vision-capable if its model can read images; that&apos;s what transcribes
          scanned documents and photos. Provide an <strong>embeddings</strong> provider too (often a different key) to
          enable semantic search — see <a href="#embeddings">Embeddings</a>.
        </p>
        <div className="manual-note">
          Provider keys tend to be rate-limited on free tiers. Adding a second provider as a lower-priority fallback keeps
          processing flowing when the first one throttles.
        </div>
      </section>

      <section id="email-setup">
        <h2>Setting up · Email</h2>
        <p>
          <strong>Why:</strong>{" "}
          so you can forward bills and statements straight into DocuMax instead of downloading and re-uploading them.
        </p>
        <p>
          <strong>How:</strong>{" "}
          under <em>Settings → Mail</em>, enter the IMAP host, port, username, password and folder of the mailbox you
          want DocuMax to watch, plus the SMTP details it should send reminder emails from. It polls the mailbox on a
          schedule; each new message&apos;s attachments are ingested (subject to the junk filter), and the sender and
          subject are stored as provenance. Use a dedicated mailbox or a filtered folder so only the mail you intend
          gets ingested. Use <strong>Save &amp; test connection</strong>{" "}
          (on both the IMAP and SMTP forms) to verify — it connects for real and shows the round-trip time or the exact
          error, so a typo or a wrong port shows up immediately instead of only once a message fails to arrive.
        </p>

        <h3>Using Gmail</h3>
        <div className="manual-note">
          <strong>Your normal Gmail password will not work here.</strong>{" "}
          Google blocks IMAP/SMTP sign-in with a regular account password — DocuMax (like any mail client) needs an{" "}
          <strong>App Password</strong>: a 16-character code generated specifically for it, which you can revoke later
          without changing your real Gmail password.
        </div>
        <ol>
          <li>
            Turn on <strong>2-Step Verification</strong>{" "}
            on the Google account, if it isn&apos;t already — App Passwords don&apos;t exist without it.
          </li>
          <li>
            Go to{" "}
            <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer noopener">
              myaccount.google.com/apppasswords
            </a>{" "}
            (or from your Google Account: <em>Security → 2-Step Verification → App passwords</em>).
          </li>
          <li>
            Create a new app password and name it something you&apos;ll recognise later, e.g.{" "}
            <span className="manual-kbd">DocuMax</span> — Google shows you a 16-character code once.
          </li>
          <li>
            Paste that code as the <strong>Password</strong>{" "}
            in <em>Settings → Mail</em>{" "}
            — for the IMAP form if you&apos;re using Gmail to receive, the SMTP form if you&apos;re using it to send
            reminders, or both if it&apos;s the same account for each.
          </li>
        </ol>
        <p>Gmail&apos;s server settings:</p>
        <ul>
          <li>
            <strong>IMAP</strong>{" "}
            — host <span className="manual-kbd">imap.gmail.com</span>, port{" "}
            <span className="manual-kbd">993</span>, TLS <strong>on</strong>.
          </li>
          <li>
            <strong>SMTP</strong>{" "}
            — host <span className="manual-kbd">smtp.gmail.com</span>, port{" "}
            <span className="manual-kbd">587</span>, TLS <strong>off</strong>{" "}
            (the connection upgrades to TLS automatically on port 587 — turning the toggle on here is for port 465
            instead, and will fail the connection test on 587).
          </li>
        </ul>
        <div className="manual-note">
          If <em>App passwords</em>{" "}
          doesn&apos;t appear under Security, 2-Step Verification isn&apos;t on yet — turn that on first and the option
          appears. Google Workspace accounts may also need an admin to allow app passwords for the organisation. A
          revoked or deleted app password fails the connection test with an authentication error, not a timeout —
          generate a fresh one and update it in Settings → Mail if that happens.
        </div>
      </section>

      <section id="telegram-setup">
        <h2>Setting up · Telegram</h2>
        <p>
          <strong>Why:</strong> the fastest way to capture paper — photograph a receipt and send it to your bot from your
          phone. It&apos;s also how reminders can reach you.
        </p>
        <p>
          <strong>How:</strong> create a Telegram bot (via BotFather) and paste its token under <em>Settings → Telegram</em>.
          Add the Telegram accounts allowed to send — only allow-listed senders are accepted, so strangers can&apos;t push
          files into your library. Then pick how updates reach DocuMax with the <strong>Delivery</strong> setting:
        </p>
        <ul>
          <li>
            <strong>Webhook</strong> — Telegram pushes each message to DocuMax. Fast, but it needs a
            <strong> public HTTPS URL</strong> (set <span className="manual-kbd">APP_BASE_URL</span>); saving the token
            auto-registers it.
          </li>
          <li>
            <strong>Long-polling</strong> — the worker connects <em>out</em> to Telegram and pulls updates, so it needs
            <strong> no public URL at all</strong> and works behind Tailscale, a home NAT or any firewall. Just keep the
            worker running; switching to this mode removes any registered webhook automatically.
          </li>
        </ul>
        <div className="manual-note">
          Long-polling is the one to choose for a private install reachable only over something like Tailscale — there is
          nothing to expose to the internet. Webhook suits installs that already have a public HTTPS address.
        </div>
      </section>

      <section id="storage-setup">
        <h2>Setting up · Storage</h2>
        <p>
          <strong>Why:</strong> by default your files live on the DocuMax server itself. If you&apos;d rather keep them
          in your own cloud — an S3-compatible bucket or your personal Google Drive — Storage points DocuMax at it.
        </p>
        <p>
          <strong>How:</strong> under <em>Settings → Storage</em> (admin only) pick one of three backends. Changing the
          backend affects <strong>new uploads only</strong> — every document records where it was saved, so existing
          files keep opening no matter how often you switch.
        </p>

        <div className="manual-note">
          <strong>Only one backend is active at a time.</strong> The three chips (<em>On this server</em>,{" "}
          <em>S3 / R2 / B2</em>, <em>Google Drive</em>) are not independent — clicking a chip both opens its settings{" "}
          <strong>and</strong> selects it as the active backend for new uploads; the active chip shows a green dot and
          &ldquo;- Active&rdquo;. This means <strong>filling in and saving credentials for a second backend also
          switches storage to it</strong>, even if you only meant to add it alongside an existing one — for example,
          setting up R2 first and later pasting in Google Drive credentials makes Drive active, silently moving new
          uploads off R2. Your R2 settings aren&apos;t lost (every backend&apos;s credentials are kept, whether active
          or not), but if you wanted R2 to stay active, click back to the <em>S3 / R2 / B2</em> chip and Save after
          configuring Drive.
        </div>

        <h3>On this server (default)</h3>
        <p>
          Files are stored on the server&apos;s document volume, organised into per-year folders. Nothing to configure —
          this is where a fresh install keeps everything.
        </p>

        <h3>S3 / R2 / B2</h3>
        <p>
          Any S3-compatible object store works through one driver. Use the <strong>preset</strong> buttons (AWS S3,
          Cloudflare&nbsp;R2, Backblaze&nbsp;B2) to prefill the endpoint pattern and region, then enter your
          <strong> bucket</strong>, <strong>access key ID</strong> and <strong>secret</strong>. Leave <em>Endpoint</em>
          blank for AWS S3; turn on <strong>Path-style URLs</strong> for Backblaze&nbsp;B2 or MinIO (leave it off for
          AWS&nbsp;S3 and R2). The secret is encrypted before it is stored and is never shown again.
        </p>

        <h3>Google Drive (personal account)</h3>
        <p>
          Stores documents in a folder of your own Google Drive. This is for a <strong>personal</strong> Google account,
          not a Workspace account. Because a self-hosted install usually runs over plain HTTP, you connect by
          <strong> pasting credentials</strong> rather than the in-browser sign-in flow (which needs HTTPS). One-time
          setup:
        </p>
        <ol>
          <li>In the Google Cloud console, create a project and <strong>enable the Google Drive API</strong>.</li>
          <li>
            Configure the <strong>OAuth consent screen</strong> for an external/personal account and
            <strong> publish</strong> it. If you leave it in &ldquo;Testing&rdquo;, Google expires the refresh token
            after 7 days and storage will start failing.
          </li>
          <li>
            Create an <strong>OAuth client ID</strong> and note the <strong>Client ID</strong> and
            <strong> Client secret</strong>.
          </li>
          <li>
            Get a <strong>refresh token</strong> — the quickest way is the{" "}
            <a href="https://developers.google.com/oauthplayground" target="_blank" rel="noreferrer noopener">
              OAuth&nbsp;2.0 Playground
            </a>
            : open its settings, tick &ldquo;Use your own OAuth credentials&rdquo;, paste your Client ID and secret,
            authorise the <span className="manual-kbd">drive.file</span> scope as your Google account, then exchange the
            code for a refresh token.
          </li>
          <li>
            In Google Drive, create (or pick) the folder DocuMax should use and copy its <strong>Folder ID</strong> from
            the folder&apos;s URL. Leave it blank to use the Drive root.
          </li>
          <li>
            Paste the Client ID, Client secret, Refresh token and Folder ID into <em>Settings → Storage → Google
            Drive</em> and Save.
          </li>
        </ol>
        <p>
          Use <strong>Save &amp; test connection</strong> to verify — DocuMax writes, reads and deletes a tiny test file
          and reports any problem. An <span className="manual-kbd">invalid_grant</span> error means the refresh token has
          expired or was revoked, so mint a fresh one.
        </p>

        <div className="manual-note">
          <strong>If a store stops working, nothing is lost.</strong> When a remote backend fails while a document is
          arriving (a bad token, an outage), DocuMax automatically saves that document <strong>on the server</strong>
          instead and shows a warning banner across the app. The banner stays until you fix the connection (a successful
          test) or switch back to <em>On this server</em>; uploads resume going to the remote store as soon as it works
          again.
        </div>

        <h3>How files are named and organised</h3>
        <p>
          On the server and in S3/R2/B2, files are bucketed into <strong>per-year folders</strong> with a unique id for a
          name. In Google Drive, all documents live in the <strong>one folder</strong> you chose, and each file is given
          a <strong>human-readable name</strong> once the AI has read it — the document date plus its name, e.g.{" "}
          <span className="manual-kbd">2026-05-01 Acme Corp cloud hosting invoice.pdf</span>. If the AI can&apos;t name a
          document, that file keeps a neutral <span className="manual-kbd">yyyy/uuid</span> name instead.
        </p>
        <div className="manual-note">
          DocuMax only ever touches files it created — it finds them by a hidden marker, not by their name — and it never
          scans your Drive folder for new files. So you can safely drop your own files into that folder: DocuMax ignores
          them and won&apos;t import or overwrite them. Just don&apos;t delete or move the files DocuMax put there, or it
          won&apos;t be able to open them.
        </div>

        <h3>Moving existing documents to a different backend</h3>
        <p>
          Switching the active backend above only affects <strong>new</strong> uploads. To relocate documents you
          already have — say, everything currently on the server, into S3/R2/B2 — use <strong>Move files</strong>,
          below the backend picker. Choose <em>From</em> and <em>To</em> and click <strong>Move</strong>: every
          document on the source backend is copied to the destination, verified, and removed from the source, while
          keeping the same record — nothing about the document itself (its metadata, tags, review status) changes,
          only where its file lives. A progress bar tracks it live with an estimated time remaining, and once it
          finishes the destination becomes the new active backend automatically, so new uploads follow along too.
        </p>
        <div className="manual-note">
          A move only ever touches documents still on the source backend, so it&apos;s always safe to click{" "}
          <strong>Move</strong> again with the same From/To if anything interrupts it (a brief outage, restarting the
          server) — already-moved documents are simply skipped, and only what&apos;s left picks up where it stopped.
          Only one move can run at a time.
        </div>

        <h3>Deleting a document — and what happens to the file</h3>
        <p>
          Deleting a document (an admin action, from its page or a bulk selection) removes it from DocuMax
          <strong> and deletes the underlying file</strong> from wherever it was stored — on the server, in S3/R2/B2, or
          in Google Drive. Each document is removed from its own backend, so a mixed library (for example, files that
          fell back to the server during an outage alongside files in Drive) is cleaned up correctly.
        </p>
        <p>
          <strong>Archiving is not deleting.</strong> <a href="#archive">Archiving</a> only tidies a document out of the
          main list — the file stays exactly where it is. Only Delete removes files. DocuMax also tidies up on its own
          during <a href="#dedup">deduplication</a>: when the same document arrives twice, the redundant copy&apos;s file
          is removed automatically.
        </p>
        <div className="manual-note">
          Storage cleanup is <strong>best-effort</strong>. If the backend can&apos;t be reached at the moment you delete
          — a bad Drive token, an outage — DocuMax still removes the document from the app and logs a warning; the file
          may be left behind in storage and would need removing by hand. This is deliberate, so a broken storage backend
          can never stop you deleting a document.
        </div>
      </section>

      <section id="taxonomy-setup">
        <h2>Setting up · Taxonomy</h2>
        <p>
          <strong>Why:</strong> types, categories, vendors, tags and document users are the vocabulary the AI and your
          rules file things under. Curating them keeps everything consistent.
        </p>
        <p>
          <strong>How:</strong> under <em>Settings → Taxonomy</em>, manage <strong>document types</strong> (Receipt,
          Invoice, Identity…), <strong>categories</strong> (Household, Medical, Finance…), <strong>vendors</strong>
          (Woolworths, NRMA…), <strong>tags</strong>, and <strong>document users</strong> — the people a document
          belongs to (e.g. family members). A document can have <strong>several types</strong>, several categories and
          several users. Vendors self-populate as the AI reads documents; add your own too. Rules and the AI can create
          new entries on the fly, but a tidy list up front gives cleaner results.
        </p>
      </section>

      <section id="users-setup">
        <h2>Setting up · Users &amp; roles</h2>
        <p>There are three kinds of user, matched to a single-household app where one person sets everything up:</p>
        <table className="manual-table">
          <thead>
            <tr><th>Role</th><th>Can do</th><th>Cannot do</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Admin</strong></td>
              <td>Everything — including deleting documents and opening Settings. The first account created is the admin, and an admin can promote any user to admin.</td>
              <td>—</td>
            </tr>
            <tr>
              <td><strong>User</strong></td>
              <td>Everything with the documents — upload, edit, approve, search.</td>
              <td>Delete documents, open Settings, or change passwords (the admin manages those).</td>
            </tr>
            <tr>
              <td><strong>AI Agent</strong> (API user)</td>
              <td>Full document access over the API with a key — upload, edit, approve, search.</td>
              <td>Open Settings or delete documents. It has no login and never sees the web app.</td>
            </tr>
          </tbody>
        </table>
        <p>Manage people under <em>Settings → Users</em>; create agent keys under <em>Settings → AI Agents</em>.</p>
      </section>

      <section id="agents-setup">
        <h2>Setting up · AI Agents &amp; the API</h2>
        <p>
          <strong>Why:</strong> to let an automation or assistant push documents in and manage them programmatically — for
          example a home-automation flow that files everything it downloads.
        </p>
        <p>
          <strong>How:</strong> under <em>Settings → AI Agents</em>, create a named agent. Its key is shown <strong>once</strong> —
          copy it then. The agent authenticates by sending <code>Authorization: Bearer &lt;key&gt;</code> and may call any
          endpoint marked <em>Agent</em> in <em>Settings → APIs</em>. You can see when each key was last used and revoke it
          instantly. A full endpoint reference lives under <a href="#api-ref">The API</a>.
        </p>
      </section>

      <section id="prefs-setup">
        <h2>Setting up · Preferences</h2>
        <p>Under <em>Settings → Preferences</em> you control the household-wide behaviours:</p>
        <ul>
          <li><strong>Timezone</strong> — anchors dates, reminders and the daily lifecycle jobs.</li>
          <li><strong>Reminder horizons</strong> — the days-before-expiry at which reminders fire (default 7, 14, 30, 60, 90).</li>
          <li><strong>Archive expired</strong> — move documents to Archived a day after they expire.</li>
          <li><strong>Archive old receipts</strong> — archive receipts once they pass an age you set (in years).</li>
        </ul>
      </section>

      {/* ───────────────────────── RULES DEEP ───────────────────────── */}
      <section id="rules-deep">
        <h2>Rules in depth</h2>
        <p>
          Rules live under <em>Settings → Rules</em>. Each rule has a name, an on/off toggle, a set of conditions, and a set
          of actions. They run after AI classification and are evaluated top to bottom, twice.
        </p>

        <h3>Conditions — the &quot;when&quot;</h3>
        <p>Choose whether <strong>all</strong> conditions must match (AND) or <strong>any</strong> (OR). Each condition tests one field:</p>
        <table className="manual-table">
          <thead><tr><th>Field</th><th>Operators</th><th>Example</th></tr></thead>
          <tbody>
            <tr><td>Document type</td><td>is · is not · contains</td><td>type <em>is</em> Receipt</td></tr>
            <tr><td>Extracted text</td><td>is · is not · contains</td><td>text <em>contains</em> &quot;warranty&quot;</td></tr>
            <tr><td>Vendor</td><td>is · is not · contains</td><td>vendor <em>contains</em> &quot;Woolworths&quot;</td></tr>
            <tr><td>Amount</td><td>is · is not · between</td><td>amount <em>between</em> 100 and 500</td></tr>
          </tbody>
        </table>

        <h3>Actions — the &quot;then&quot;</h3>
        <table className="manual-table">
          <thead><tr><th>Action</th><th>Behaviour</th></tr></thead>
          <tbody>
            <tr><td>Set document type</td><td>Single value — <strong>overrides</strong> what the AI chose.</td></tr>
            <tr><td>Set vendor</td><td>Single value — overrides the AI.</td></tr>
            <tr><td>Set expiry</td><td>Document date + N days/months/years (falls back to today if the document has no date).</td></tr>
            <tr><td>Add categories</td><td>Adds to whatever&apos;s already there (accumulates).</td></tr>
            <tr><td>Add users</td><td>Adds document users (accumulates).</td></tr>
            <tr><td>Add tags</td><td>Adds tags (accumulates).</td></tr>
          </tbody>
        </table>

        <h3>How conflicts resolve</h3>
        <ul>
          <li><strong>Single-value actions</strong> (type, vendor, expiry) use <em>first-match-wins</em>: the first matching rule sets it; later rules don&apos;t override it. They <em>do</em> override what the AI proposed.</li>
          <li><strong>Multi-value actions</strong> (categories, users, tags) <em>accumulate</em> across every matching rule, on top of the AI&apos;s values.</li>
          <li>Values a rule assigns are created if they don&apos;t exist yet — a rule can introduce a new type or category.</li>
        </ul>
        <p>Each rule tracks a <strong>hit count</strong>, and every document records which rules fired (shown on its page), so automation stays explainable.</p>

        <h3>Built-in rules</h3>
        <p>A fresh instance ships with two, which you can edit or delete:</p>
        <ul>
          <li><strong>Passports → Identity</strong> — when the text contains &quot;PASSPORT&quot;: set type Identity, add the Passport category, tag <em>identity</em>.</li>
          <li><strong>Warranty receipts → 1-year warranty</strong> — when the type is Receipt <em>and</em> the text contains &quot;warranty&quot;: set expiry to the document date + 1 year, tag <em>warranty</em>.</li>
        </ul>

        <h3>Worked example — the two-pass chain</h3>
        <p>Suppose you have two rules, in this order:</p>
        <ol>
          <li><em>When</em> vendor is &quot;Acme&quot; <em>then</em> add tag &quot;acme-supplier&quot;.</li>
          <li><em>When</em> text contains &quot;ACME PTY LTD&quot; <em>then</em> set vendor &quot;Acme&quot;.</li>
        </ol>
        <p>
          On the <strong>first pass</strong>, rule 1 doesn&apos;t match (vendor isn&apos;t &quot;Acme&quot; yet), but rule 2 sets the vendor to
          &quot;Acme&quot;. On the <strong>second pass</strong>, rule 1 now matches and adds the tag. Because DocuMax evaluates the set
          twice, a rule can act on what an earlier rule produced — even when the rules are listed in the &quot;wrong&quot; order.
        </p>
        <p>To apply new or changed rules to documents you already have, <strong>Reprocess</strong> them (per document, or a batch from the Inbox).</p>
      </section>

      {/* ───────────────────────── API ───────────────────────── */}
      <section id="api-ref">
        <h2>The API</h2>
        <p>
          Everything the app does over HTTP is documented under <em>Settings → APIs</em>, grouped and marked with who can
          call each endpoint (Agent, Admin, You, or Public). The same reference is served as JSON at{" "}
          <code>GET /api/docs</code>, so an AI Agent can fetch it directly with its key.
        </p>
        <p>An agent authenticates on every request with its key:</p>
        <pre className="manual-code">curl -X POST https://your-host/api/documents \{"\n"}  -H &quot;Authorization: Bearer dmx_your_key_here&quot; \{"\n"}  -F &quot;files=@receipt.pdf&quot;</pre>
        <p>
          Agents can upload, read and edit documents, approve, reprocess, search, and read the taxonomy — the same reach as
          a regular user. They cannot open settings or delete documents.
        </p>
      </section>

      <footer className="manual-foot">
        <p>DocuMax · self-hosted personal document management.</p>
      </footer>
    </article>
  );
}
