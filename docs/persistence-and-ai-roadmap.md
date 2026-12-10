# Okestre — Local-first, Cloud and Enterprise architecture

## ADR 001: preserve the local-first core

Status: accepted direction, incremental implementation. Desktop remains the primary
edition; Cloud and Enterprise are future deployment profiles, not parallel codebases.
No external database, account, or network service is required for Desktop persistence.

| Profile | Core storage | Search | Execution |
| --- | --- | --- | --- |
| Desktop (current) | SQLite + local filesystem | FTS5 and vector adapter planned | Local Python backend and MCP |
| Cloud (future) | PostgreSQL, object storage as needed | PostgreSQL FTS + pgvector candidate | Shared API and workers |
| Enterprise (future) | Deployment-specific PostgreSQL | Tenant/ACL-aware retrieval | Private deployment, dedicated policies |

Do not implement cloud by putting the SQLite database on a shared/network drive.
Keep project identity, authorization, business rules and provider-independent contracts
in the application layer. A future PostgreSQL adapter will require its own migrations,
transactions, tenancy, concurrency and integration tests. SQLAlchemy helps but is
not itself a complete portability guarantee.

## Phase 1 — core persistence foundation

The existing gitide.db path, models and public SessionLocal/get_db contracts remain
unchanged. gitide_server/persistence.py constructs the local SQLite engine and
enables WAL, busy_timeout=5000ms, foreign_keys=ON and synchronous=FULL on each
connection. WAL requires a supported local filesystem, not a network share.
Foreign keys prevent new invalid references; existing orphans are reported by
health checks, never silently removed.

gitide_server/database.py initializes the schema inside BEGIN IMMEDIATE, recording
additive migrations in okestre_schema_migrations (1: legacy project storage columns;
2: indexes for project activity, snapshots, pending commands and device/root).
Future unknown migration versions fail closed. Migration failure rolls back.
No tables or existing fields are dropped. This phase does not change independently
managed OAuth, device, integration or project database stores.

### Maintenance (developer/administrator CLI)

Using the Python environment of the official project:

```powershell
.venv-sdk/Scripts/python.exe -m gitide_server.persistence health <existing-db>
.venv-sdk/Scripts/python.exe -m gitide_server.persistence backup <existing-db> <new-backup-db>
.venv-sdk/Scripts/python.exe -m gitide_server.persistence recover <backup-db> <new-recovery-db>
```

Supply explicit paths; the parent of the destination must already exist and support
atomic hard-link creation (e.g. NTFS). No overwrite is allowed. Backups use the
SQLite online backup API rather than copying a live file without its WAL. Integrity
is verified before publication; the new file is standalone. Health reports SQLite
version, journal mode, quick check, foreign key violations and a runtime FTS5 probe.
A nonzero CLI exit indicates a failed health check or an error.

A recovered file is NOT automatically swapped into the active installation. Stop
Okestre and follow an approved recovery procedure before replacing any live data.
A complete installation backup also needs the other databases, credentials/keys
and project files; this helper covers one SQLite file, not a whole profile.
Backups contain application data; use a protected local directory and restrict
access. SQLite files are not encrypted by default. No automatic backup retention,
backup scheduler or packaged maintenance UI is introduced in this phase.

### Validation

Run tests/test_persistence.py using an isolated GITIDE_DATA_DIR and pytest basetemp.
Verify clean initialization, legacy upgrade, atomic migration failure, unsupported
future schema rejection, referential integrity, WAL concurrency, backup including
committed WAL, recovery without overwrite, and legacy orphan reporting.
The actual production profile is not used as a test fixture.

## Phase 2A — Native AI Gateway

`gitide_server/ai/gateway.py` provides the process-local admission controller,
explicit OpenAI/Codex provider registry, configuration preflight, scoped run IDs
and synchronous completion adapter. `ai/runtime.py` remains the compatible SSE
entrypoint and routes to the existing SDK and Codex adapters. The gateway does
not retry a failed run or switch account/provider automatically.

- Native agent, contextual assistants and native workflows use the shared
  runtime. Existing authorization, workflow approvals and project-bound tool
  dispatch remain authoritative; no extra tools are granted by the gateway.
- Legacy text-completion endpoints (Git, QA, TAP, specification, test generation,
  Ops planning and estimation) route through the gateway; local configuration
  checks allow Codex without an API key and OpenAI with an environment key.
- Discovery URL image conversion uses an explicit OpenAI-only adapter and the
  selected model; Codex mode retains text extraction without API billing.
  The selected API model must support image inputs for image captioning.
- Admission: eight runs per Python process, four per project. Requests over
  these limits fail immediately; there is no distributed queue or global limit
  across processes. Native OpenAI agent: at most 300 seconds, 50 turns and
  50 admitted tool dispatches. Codex: at most 180 seconds and 12 tool calls;
  the existing stricter Codex context/token rules still apply. OpenAI text
  completion uses a 40-second HTTP timeout and no automatic SDK retries.
- SSE events preserve the existing event types and add run_id/provider. The
  existing ActivityLog stores AI_RUN metadata (scope, run ID, duration,
  provider/accounting type, outcome and admitted tool dispatch count). No
  prompts, results, credential fields or response bodies are stored in this
  new event. Codex AGENT_USAGE is retained separately. Log persistence is
  best-effort and does not implement a financial budget or compliance audit.
- Model selection is explicit; OpenAI validates local configuration, while
  Codex retains its own account/model settings. Preflight does not prove
  provider access. No external database or new UI panel is required.

Validation: tests/test_ai_gateway.py plus native SDK, Codex, contextual assistant,
workflow, Harness and persistence regression suites. The tests use simulated
models/providers and isolated local databases; real account and packaged Desktop
smoke tests remain release gates.

## Phase 2B — Builder gateway

The Python parent owns provider admission and credentials. The project-bound
Node child uses private stdin/stdout RPC with run IDs; there is no generic
HTTP provider proxy. OpenAI calls go through Python; Codex keeps its account
adapter and visual manifest. One Builder run per project child and shared
process-local admission limits apply. Visual edits remain inside the editor.
The local bundle is generated from the Okestre-owned staged copy, not upstream.

## Phase 3 — AI Security & Policy Engine

- Credential vault: Windows CurrentUser DPAPI; POSIX Fernet with a profile-local
  key restricted to owner access. Legacy plaintext configuration migrates
  atomically on read. Blank input retains the existing key; explicit removal
  or replacement is supported. GET returns metadata only and is not cacheable.
  Administrator configuration changes preserve the existing authentication
  contract. Invalid input errors must not echo credentials.
- Policy boundary: deterministic context limits, role validation, registered
  tool permissions, project-relative file checks, protection of selected
  credential paths, links and device names, and best-effort redaction of known
  secrets in prompts/results. The Builder applies the policy over its private
  gateway; its project reader remains read-only and independently bounded.
- Native critical operations: shell, raw SQL, deploy and specified infrastructure
  tools require authenticated root-session review in the native agent. The
  server binds one approval to user, project, tool and exact canonical argument
  digest, with a five-minute TTL and atomic one-use consumption. The UI fetches
  the authoritative preview and explicitly approves or rejects it; a rejected
  operation cannot be consumed. Retry the same arguments if the model already
  returned. Approval does not itself execute anything. Sensitive values are
  redacted in previews. Requests are in memory, bounded and lost on restart;
  this is not a durable or distributed approval queue.
- Contextual assistants do not gain permissions or the ability to authorize
  critical actions; use the native agent for such operations. AgentFlow retains
  its signed per-user/project checkpoints and explicit gates before writes.
  Harness preparation retains its existing document-only constraints. Ordinary
  allowed file edits and visual editor actions do not require an extra critical
  operation approval.
- AI_POLICY_DENIED and AI_RUN activity metadata are best-effort and exclude
  argument/prompt/result payloads. This is not an immutable compliance audit.

Limitations: existing non-AI terminal/MCP/API and infrastructure permissions are
separate from this policy. Approved shell and SQL are not OS/database sandboxes;
they retain the user's execution privileges. Redaction is not a complete DLP
solution; explicit attachments, saved conversation history, unknown secrets,
external tools and same-user code are not comprehensively isolated. The Windows
vault is tied to its user/profile; restoring elsewhere may require re-entering
the key. Existing historical backups cannot be retroactively sanitized.
Future phases require durable policy and audit, tenant/resource ACLs, isolated
workers, model capability catalog, distributed admission, usage budgets,
observability and evaluation. Do not treat this desktop foundation as Enterprise
security certification.

Validation: tests/test_ai_security.py, tests/test_ai_gateway.py,
tests/test_builder_gateway.py, the Builder JS suites, native agent browser,
AgentFlow/Harness and persistence regressions. Real provider access and packaged
Desktop remain manual release gates. Use an isolated test project; do not test
credential disclosure against real secrets.

### Phase 3 technical acceptance — 2026-12-09

Consolidated regression in C:\projects\okestre-final (MCP project 1),
isolated profile and temporary files under outputs/validation-temp:
137 Python/Playwright tests passed, 1 historical pre-iframe test skipped,
18 subtests passed; 7 Node tests passed. Both commands exited with code 0.
Python compileall and node --check of the host scripts and local Builder
bundle passed. 53 dependency/framework deprecation warnings remain.
The current iframe bridge was exercised in a real Edge browser with mocked
provider and approval responses (approve, reject, unavailable). Separate
backend tests verify exact argument binding, user/project isolation, expiry,
single use and atomic consumption. These are not real provider or installer
tests. The historical UI test is explicitly retained as skipped because
the old DOM is no longer served.

Manual acceptance (use a disposable project and synthetic sensitive files):
1. OpenAI: register, reopen settings, change model without entering the key,
   replace and explicitly remove the saved key; verify actual provider access.
2. Codex: connect account and perform a benign request; verify no API fallback.
3. Native agent: read an allowed file, verify protected/out-of-project direct
   reads fail; enable a benign shell tool and approve/reject a harmless command.
   Approval alone is not execution; retry the same arguments if necessary.
4. Builder: create and edit a visual component, switch providers, save and reopen.
5. Contextual assistants: verify document/flowchart actions; AgentFlow: verify
   explicit approval before writes; switch projects and restart to check scope
   and persistence.
6. Validate an updated development runtime or newly packaged Desktop.
   No installer was built during this phase's technical acceptance.

Status: technical regression gate passed for the implemented desktop scope;
functional homologation and packaging/release gates remain open. Prompt Registry
is the next implementation phase. Do not claim OS sandboxing or Enterprise
security certification.

## Phase 4A — Prompt Registry (native foundation)

Schema migration 3 adds ai_prompt_defaults, ai_prompt_versions and
ai_prompt_heads to the existing local SQLite database. Built-in templates
(native.agent and native.contextual) preserve the original presentation
prefixes. Project versions are append-only through the application and
protected against SQL UPDATE by triggers; deletion of a project cascades
its versions and heads. Version 0 is the built-in default, local versions
increase monotonically, and activation changes the revision without
rewriting history. Publishing and activating use BEGIN IMMEDIATE and
compare-and-swap revision checks. A SHA-256 digest verifies template integrity.
The limit is 8 KB and 100 versions per project/template.

Administrative routes under /api/projects/{project_id}/agent/prompts list
templates, fetch history or a historical version, publish and activate
(including rollback to version 0). An authenticated root session is required;
a bearer alone cannot edit. Responses are non-cacheable. Known credentials
are rejected on publication, but this is not comprehensive secret detection.

The native agent resolves a snapshot once per run/stage, before provider
dispatch. Both native providers and contextual assistants use this snapshot.
AI_RUN and SSE carry key/version/revision/hash/origin, not the template body
or the dynamic prompt. AI_PROMPT_VERSION records administrative changes
without template bodies. Existing operational rules, Markdown references,
skills, workflow constraints and the deterministic Security Policy remain
outside the editable presentation template. No user messages or tool output
are automatically stored in the registry.

Technical verification: 103 tests passed across the registry, persistence,
security, native gateway, SDK, Codex and workflow/contextual regressions;
Python compileall passed. 60 existing framework/deprecation warnings were
reported. This is a native foundation, not complete Phase 4 acceptance.
The Builder, legacy completion templates, administration UI and full
consolidated browser/packaging checks remain follow-up work. The registry
does not yet version every instruction or capture the entire rendered prompt.
No installer was produced.

## Phase 4B — Prompt Management Studio and wider integration

Schema migration 4 adds two built-in keys without changing existing defaults,
project versions or revision heads: builder.visual and completion.guidance.
Both default to empty supplemental guidance, so projects retain their prior
behavior until an administrator publishes a customization. A schema-3
upgrade test verifies preservation of an existing customized template.

Settings → Prompt Registry (Inteligência artificial) is a dedicated
project-scoped administrative surface, separate from the existing copyable
operational Prompts and Skills. It provides four templates, active version
and revision/hash metadata, an editor with UTF-8 byte count, version history,
side-by-side active/historical comparison, explicit publish and activation
(including the default), and bounded responsive layouts using the shell theme.
In-memory drafts are scoped to project and template; stale revisions prevent
publication until the user reviews/discards the draft. Requests carry
generation checks and are aborted when switching context. The API remains
the authorization and compare-and-swap boundary.

The Builder's Python-owned admission resolves builder.visual once per run,
passes supplemental instructions over its private child IPC, and records
the pinned metadata in AI_RUN. Both the OpenAI system message and Codex
base instructions retain their original operational instructions. The
project-scoped completion adapters use completion.guidance for OpenAI
and Codex, preserving existing task instructions and response formats.
Unscoped completions retain their previous behavior. The local staged
Builder bridge and bundled JS assets are regenerated without modifying
the upstream Builder checkout.

Technical acceptance (2026-12-09): consolidated regression, 151 Python/
Playwright tests passed, 1 historical pre-iframe test skipped, 18 subtests
passed; 7 Node tests passed; both exit codes zero. Python compileall,
settings JS and generated Builder JS syntax checks passed. 82 deprecation
warnings reported. The real Edge browser exercised the actual registry API,
publication, historical comparison, rollback, stale draft protection and
compact layout. Private Builder IPC test exercised the actual Node/Python
transport with a simulated OpenAI model; the Codex bridge and completion
tests use simulated providers. No external AI request or installer build
was performed.

Scope: versioned presentation guidance, not full immutable rendering of
every system prompt, dynamic context, provider instructions or tool schema.
ChatGPT Work, external integrations and copyable operational prompts remain
outside the registry. Historical comparison is side-by-side, not a
line-level diff. Drafts are not durable across restart. Security policies
and permissions remain enforced separately; prompt guidance is not an
authorization mechanism.

Manual homologation: open Settings → Prompt Registry in an updated
development instance, publish a harmless style instruction, verify the
native agent and Builder with the actual configured providers, compare and
reactivate an earlier version, then switch projects and restart to verify
scope and persistence. Use a controlled test project. Packaging and real
provider acceptance remain release gates.

## Phase 5 — Knowledge Engine (local lexical RAG)

Schema 5 introduces project-scoped source registrations and text chunks with
transactional FTS5 triggers. The existing SQLite backup, migration and foreign
key contracts remain in place. Sources are explicitly registered, indexed,
enabled/disabled and removed through Settings → Knowledge Engine. Source
removal deletes the derived index, not the original file. It is not secure
erasure of SQLite free pages, WAL, backups or previous conversations.

Supported ingestion: UTF-8 Markdown, text, selected code formats, Tiptap,
text-bearing PDF, DOCX main-body paragraphs/tables, visible XLSX sheets
(stored cell values, including cached formula results if present; no
calculation), and PPTX slide text. Office is parsed as bounded ZIP/XML without
filesystem extraction, external relationships, macros or embedded-object
execution. No OCR, images, legacy Office, rich layout reconstruction, notes,
charts or complete document fidelity is promised. Existing schema 5 stores
extracted binary documents with kind=text; format is derived from the
canonical filename extension. References to extracted text are not original
file line numbers.

Limits: 500 sources/project, 512 KiB input and extracted text/source, 4 MiB
total expanded Office entries, 256 ZIP entries, 40 PDF pages or workbook/
presentation parts, 10,000 worksheet cells, 1,600-character chunks with
160-character overlap. Search uses quoted conjunctive lexical terms, up to
12 terms and 40 candidates, and revalidates current source bytes and exact
chunk contents before returning results. SQLite BM25 is lexical, not semantic,
and candidate limits can reduce recall. PDFium calls in the knowledge parser
are serialized. Limits and secret-pattern checks are not an OS sandbox, DLP,
or a guarantee against hostile documents. Index trusted documents only.

Local preview has five evidence slots and an 8 KiB context budget. AI retrieval
is opt-in through search_knowledge in API Agents; Builder uses the private
project-bound IPC wrapper, and AgentFlow additionally requires stage tool
permission. Root session required; contextual page assistants and legacy
workflow paths do not inherit project-wide retrieval. Each run/stage has at
most two searches, 4 KiB per search and 8 KiB cumulatively. Selected evidence
is sent to the selected AI provider when retrieval is invoked and can consume
provider usage. No automatic ingestion, embeddings or provider fallback.
Knowledge evidence cannot grant tool permission or replace approval gates.

Final answer citation checking marks syntactically valid K-identifiers not
returned in the current execution as unverified, and warns when retrieved
evidence is not cited. It does not establish factual entailment, validate
every arbitrary reference format, or revalidate sources at answer completion.
Builder OpenAI intermediate text is not checked as a final answer. AgentFlow
outputs and chat histories can retain provider-generated content; index
removal does not revoke information already transmitted.

Manual acceptance: register non-sensitive test files in a test project,
index, query, verify references, edit and reindex a source, disable/remove,
switch projects and restart. Enable search_knowledge and test both providers
in the native agent and Builder; test an explicitly authorized AgentFlow
stage. Verify denied access, no automatic provider calls during local search,
and that output references are genuine. The release installer and live
provider acceptance remain separate gates. PDF/Office extraction is bounded
but not fully isolated; scale benchmarking, broader formats, semantic
groundedness evaluation and fine-grained ACLs remain future work. Vector Search
(phase 6) requires a separate explicit embedding/data policy.

## Architecture evolution (ordered deliverables)

1. Core persistence: local policy, migrations, indexes and recoverable backups.
   Remaining: coordinate profile-wide backup, automatic retention and other stores.
2. AI Gateway + policy boundary: shared request/run identity, adapters for native
   Codex and OpenAI API, allowed model/provider selection, credential vault,
   preflight authorization and unified operational limits. No silent fallback from
   subscription to billable API. Cover Builder and page assistants via explicit
   adapters, not a second independent gateway.
3. Prompt registry: immutable versions, hashes, rollback, run attribution; preserve
   current Markdown and Skills as inputs.
4. Knowledge engine: project-scoped sources, incremental ingestion, deterministic
   chunk IDs and content hashes, ACL filtering before retrieval, citations with
   source version. Start with FTS5; validate a Windows-packaged vector adapter
   before adopting it. Embeddings require explicit provider/data policy.
5. Hybrid retrieval/reranker: evaluate quality against a project dataset before
   selecting the vector backend, reranker or semantic cache.
6. Observability: local trace/span and tool metadata without secrets, correlation
   across runtime and tools, configurable retention; export is opt-in.
7. FinOps: usage measurements, separate subscription and API accounting, budgets
   and preflight reservations, actual or estimated costs explicitly labeled.
8. Evals: deterministic tool and safety tests, retrieval relevance, groundedness
   and task-completion regression datasets.
9. Cloud: PostgreSQL provider, tenant membership and resource ACLs, shared workers,
   durable queue/checkpoints, migrations/backups, concurrency/load tests.
10. Enterprise: tenant-wide policy/audit, SSO/RBAC, key management, private network
    deployment, retention and disaster recovery validated against requirements.

Physical separation into ai.db, knowledge.db and observability.db is a candidate
when each module has measured storage/retention needs. Do not introduce empty
databases or cross-database transactions before designing their consistency and
backup contracts. Avoid mandatory cloud services and premature microservices.


## Context-specific execution policies

The Builder regression exposed by 1.10.57 came from the shared Codex cap
of 12 tool calls and 180 seconds, including tool discovery. The new
execution_policy.py separates provider identity from local operational
budgets. API Agents settings persist administrator-controlled profiles.
Defaults (idle seconds / hard seconds / operations / discoveries /
OpenAI turns): Builder 180/1800/100/150/200; native agent
180/1200/60/0/100; contextual page 120/600/20/0/40; workflow
180/1200/40/0/80; completion 120/300/8/0/8 (no tools exposed).
Legacy explicit per-call reductions remain effective. Workflow batch
ceilings, stage limits and approval gates remain independent. Knowledge
retains its separate two-search and 8 KiB evidence budget.

The streaming watchdog renews its inactivity deadline on recognized
provider deltas and tool progress, never SSE keepalives. A hard safety
ceiling remains. The private Builder IPC counts discovery separately
from operations and serializes Codex tool dispatch; consecutive
identical arguments and identical results trigger a repeat guard
before the fifth operation. It is a heuristic, not proof of semantic
progress or protection against every possible loop. Direct non-streaming
OpenAI calls use bounded transport timeouts rather than streaming
watchdogs; transport timeout is not an absolute OS execution guarantee.
RPC, context, token, provider quota and file limits still apply.
No automatic replay of edits or permission expansion; cancellation or
timeout cannot undo already-started external operations. Partial-save
confirmation and separate failure codes remain in the Builder.

## Phase 6 — Vector Search (Desktop foundation)

Schema 6 adds a per-project retrieval policy and a vector table linked to
existing knowledge chunks by cascading foreign key. Existing projects
remain lexical by default. The local store uses normalized 256-dimensional
float32 vectors, exact cosine ranking with bounded candidates, and reciprocal
rank fusion (RRF) of lexical and semantic rankings. No vector extension,
external database, or separate cloud service is required for persistence.

The first embedding profile is OpenAI text-embedding-3-small (256 dimensions).
The adapter is isolated from the selected inference provider. An administrator
must explicitly select semantic or hybrid mode in the project Knowledge
Studio; this authorizes embedding requests in Studio and authorized
search_knowledge executions, including Codex, with separate API billing.
The same project mode governs Native Agent, Builder and AgentFlow through
KnowledgeSession. Existing tool permissions and context/citation budgets
remain unchanged. A return to lexical mode prevents new embedding requests
and retains the existing local vectors. Source disable/removal and changed
chunks delete associated vectors; unchanged exact segments retain their
vectors across reindex. Text ingestion never calls an embedding provider.

Generate vectors explicitly for an indexed source, at most 32 segments per
request; repeated requests skip current vectors. A source revision, canonical
file bytes, parser version, exact chunks and secret checks are validated
before external transmission and before committing. Index transactions are
atomic per batch; no background generation, automatic retries, or inference
provider fallback. The per-process limit is four embedding operations,
one per project. Max 20,000 vectors/project; no automatic financial budget
or exact token-cost calculation. The OpenAI adapter uses a 20-second transport
timeout, no automatic retries, fixed API endpoint and existing credential
vault/environment. A query may be sent externally only after project opt-in;
if the vector index or provider is unavailable, explicitly reported lexical
fallback preserves local retrieval. Returning to lexical mode cannot recall
data already transmitted. Pattern-based secret checks are not complete DLP.

Search revalidates the canonical source and citation metadata before
returning evidence. Local vector storage is not encrypted by default.
Exact cosine search is a bounded Desktop baseline, not an ANN index or a
production-scale performance certification. The first profile is fixed
rather than user-selectable; alternative/local embedding providers, semantic
relevance benchmarks on real corpora, larger-scale performance tests,
token-cost accounting and live provider/packaged installer acceptance are
separate gates. Synthetic vectors in automated tests do not establish
semantic accuracy of the real model.

Manual acceptance: with non-sensitive test documents, select hybrid mode,
generate vectors in batches, search synonyms and lexical terms, verify
citations, edit/reindex, switch projects, disable a source and verify
lexical fallback/opt-out. Confirm the API charges separately from Codex.
Do not enable vector mode for confidential sources without authorization
to transmit their content to the embedding provider.

### Phase 6 technical validation — 2026-12-09

Official project C:\projects\okestre-final, MCP 1. Test profiles and temporary
databases were isolated under outputs/validation-temp. Seven new vector tests
cover opt-in, lifecycle, provider failure, protected data, revision races,
incremental reuse, migration and RAG/API retrieval. The Knowledge Studio
browser test covers configuration, textual fallback and opt-out.

- First expanded regression: 178 passed, 4 failed. All four failures are in
  unchanged tests/test_harness_engineering.py: its fixture does not initialize
  files in the false case, and three path tests only assign a string inside
  pytest.raises, without calling application code.
- Final selected regression (excluding that placeholder-only file, not
  altering it): 176 passed, 1 failed, 221 warnings. The failure is
  test_agentflow_editor_roundtrip_and_run_panel: Playwright timed out
  clicking a node whose element existed but was not visible.
- Isolated recheck: 8 passed (all seven vector tests and Knowledge Studio
  browser), 1 failed (the same AgentFlow browser test).
- Python compileall and JavaScript syntax passed; 11 Node regression tests
  passed. All embedding tests used simulated providers, not a real API key.

The source implementation is available, but the overall release regression
gate is open. No installer or version change was made. Live provider
homologation and packaged runtime acceptance remain outstanding. The full
Builder build script uses an external source junction; it was not invoked.
Do not modify or compile an external checkout to package this phase.

## Phase 7 — Observability & Tracing (Desktop foundation)

Schema 7 adds local project-scoped traces and retention policy. Existing
activity logging remains independent. Native gateway runs, completion calls,
Builder IPC and knowledge retrieval/indexing record bounded operational
metadata; AgentFlow uses the native gateway per stage. The run identity is
shared with existing gateway events. Nested retrieval spans correlate within
the current execution. The Settings → Observability & Tracing panel lists
completed records, filters by provider and operation, shows durations,
outcomes, P95 latency, reported API tokens and trace details, and supports
explicit JSON export. Administrative session and existing project/API
authorization are required.

No prompts, credentials, tool arguments, file paths, raw results or provider
response content are included in traces. External SDK tracing remains
disabled. Token observations are nullable; Codex thread counters are not
per-run billing, and embedding costs are not included in inference totals.
Adapter duration includes tool time. Retention defaults to 30 days, adjustable
from 1 to 90; caps are 2,000 traces/project, 20,000/profile and 256 spans/trace.
Cleanup is opportunistic on writes, reads and policy changes, not a timer or
secure erasure. Disabling new traces does not clear existing records or the
separate activity log. Persistence is best-effort; crash recovery, live
in-flight tracing, cross-process distributed correlation, cost accounting,
provider-real acceptance and packaged runtime acceptance remain separate gates.

## Phase 8 — FinOps & Cost Management (Desktop foundation)

Schema 8 adds project-scoped USD budget policies, administrator-managed model
rate snapshots, an API financial ledger and an independent Codex observation
ledger. The FinOps settings panel supports monthly UTC views, inference and
embedding amounts, pending holds, unknown usage, manual tariffs in USD per
million tokens, budget configuration and reconciliation. Amounts are stored
as integer microdollars; rates are not fetched automatically and must be
verified by the administrator. Estimates use reported input/output token
counts at the exact configured model's snapshotted rates, with no cache
discount, taxes, currency conversion or other provider fees. This is not
the provider invoice. Manual reconciliation preserves the original estimate
and records the administrator and time; no arbitrary payload is stored.

The default budget is disabled (zero), preserving existing behavior. A
positive limit requires positive configured holds for inference runs and
embedding calls. Reservations use a serialized SQLite transaction before
the project-bound OpenAI gateway call, native stream/AgentFlow stage,
Builder OpenAI run or OpenAI embedding request. No hidden retry, provider
switch or reservation of the Codex subscription. Completed full token
observations settle at the configured rates. Missing/incomplete usage or
rates are unknown, not zero. Unknown records retain holds and block new
billable calls while a positive budget is configured; pending records with
no prior hold also block. An administrator may reconcile stale pending
records after 24 hours only after checking the provider account. The ledger
does not depend on the trace-retention policy. Codex thread observations
are recorded separately without monetary conversion or summing cumulative
thread counters. Missing observations stay null.

A reservation is an administrator-selected margin per execution, not a
mathematical upper bound on cost or per-turn token admission. Multi-turn
inference can exceed its hold; the overrun is shown and future reservations
can be blocked. Usage is attributed to UTC month of admission. Unscoped
calls, use outside Okestre, provider-side fees and external billing are not
covered. The system does not guarantee account-level spending limits.
Provider failures may still incur charges. Reconciliation is manual, not an
import of invoices. No backfill from previous traces. Financial records are
retained until project deletion; automated financial retention/export,
account-level cost import, cached-input rate support, per-turn reservation
and large-ledger benchmarks remain separate work. The UI lists up to 100
entries per page. Financial access requires the existing root session and
project authorization. No real charges are incurred during simulated tests.

Manual acceptance: configure tariffs for the exact models in a disposable
project, use a small local budget with adequate reserve values, verify
a permitted and blocked inference call, compare usage against provider
records, test embedding separately, confirm the Codex subscription does
not enter USD totals, and reconcile unknown usage after provider review.
Validate backup/restore and migration on an existing desktop installation
before distribution. Packaging and live-provider billing reconciliation
are separate release gates.

### Phases 7–8 consolidation

Schema 9 adds nullable cached-input tariffs, rate snapshots and reported
cached-input token counts without rewriting existing ledger records.
A configured cached-input rate discounts only valid observed cached tokens;
missing cache details use the standard input rate. Cache writes, other
modalities, service tiers, taxes and fees remain outside this estimate.

The native OpenAI Responses model and the Builder's actual OpenAI chat
adapter now consume the initial admission hold on the first provider call,
settle each call separately, and reserve before each following call. Each
turn retains the parent run ID. Financial denial prevents the next call;
a failed settlement leaves a pending hold and prevents further calls in
that execution. The reserve remains an administrator-set margin, not a
maximum cost guarantee. Embeddings and single-call completions retain
their own reservations. Mock adapters retain the aggregate accounting
compatibility path.

Schema 10 adds scoped provider-cost snapshots, imported from complete
OpenAI Costs API JSON filtered and grouped by provider project ID. The
application validates the UTC interval, currency, project scope, duplicate
buckets and pagination completion, stores only aggregate amount, coverage,
actor, timestamp and digest, and compares it with local estimates. This
does not overwrite ledger entries, infer per-call bills, adjust the budget
or establish the authenticity of a user-supplied export. A versioned JSON
rate catalog can be imported atomically in batches of up to 64 rates.
No automatic scraping or account-level API access is performed. The
administrator must verify the catalog and export; provider Costs API
access requires an organization administrative credential and is a separate
acceptance gate. Official references:
https://developers.openai.com/api/docs/pricing
https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs

Observability now exposes process-local admitted gateway executions and
open spans via a scoped administrative endpoint. The settings panel polls
every two seconds while visible. Disabling tracing suppresses live
display. Standalone local knowledge operations, other processes, crashed
runs and distributed correlation are not covered by this live view.
Provider-real acceptance, existing-installation upgrade/backup testing,
large-ledger benchmarks and installer packaging remain separate gates.

### Release 1.10.63 — homologation and provider cost synchronization

Schema 11 adds provenance for the latest provider cost snapshot. Previous
snapshots remain marked json_import; direct queries are marked provider_api.
In FinOps, an administrator can explicitly query the official OpenAI Costs
API for one provider project and one UTC month, up to the last closed UTC
day. The GET request uses a temporary organization admin credential entered
in the local Desktop panel, never the configured model API key. It is not
written to application configuration, the SQLite ledger, or application
responses. The route requires the existing API authentication, root session,
loopback client and host, and same-origin requests. No background polling,
inference, or external write is performed. The transport is fixed to the
official HTTPS endpoint, rejects redirects, limits concurrency and response
size, and sanitizes failures. The query requests up to 31 daily buckets;
incomplete pagination, missing coverage, currency/scope mismatches and
unexpected responses fail closed without replacing the prior snapshot.
Imported costs remain informational and do not change budgets or reconcile
ledger entries automatically.

The public pricing documentation is not a verified machine-readable
contract for the exact account tariff. Tariffs remain administrator-reviewed
manual or JSON inputs, including cached-token rates; automatic price scraping
or automatic application of guessed rates is deliberately excluded.
Distributed tracing remains a separate architectural gate, not claimed by
the local process-only live view.

Regression of the release source: 234 Python/integration/browser tests and
5 Node updater tests passed; Python and JavaScript validation exited zero.
The previous high-volume naive UTC deprecations were removed from the local
database defaults and VCS without changing stored timestamps. Two FastAPI
shutdown lifecycle deprecation warnings remain. Direct cost synchronization
was tested against a simulated HTTP transport, including authentication,
project scope, complete coverage, failure redaction and unchanged prior
snapshots. No real organization key or paid request was used.

The packaged previous release was started using a disposable profile under
the official project; its schema 6 contained a synthetic indexed document.
A SQLite-consistent backup and recovery copy passed quick_check and retained
the project and schema 6. Actual customer profiles were not accessed.

Release packaging completed with exit code zero (backend and Electron/NSIS).
Installer: outputs/okestre-electron/Okestre-Setup-1.10.63-x64.exe
Size: 423307497 bytes.
SHA-256: 3764bef53066510e2559c77528b51dd476591822567f7bfc76a056e77ed645c0

Official Windows icon resources were verified at all seven sizes (16–256 px)
in the installer, Electron application and backend executable. Authenticode
signing was disabled by the existing build configuration. The packaged
1.10.63 application was launched with the isolated previous-version profile.
The upgrade from schema 6 to 11 preserved the existing project and searchable
knowledge source. The smoke scenario passed budget policy, cache tariff,
offline cost import, live tracing, FinOps panel and direct-sync control
checks without calling any real provider. SQLite quick_check returned ok
and foreign_key_check returned zero violations. Test evidence is in
outputs/validation-temp/release-11063-upgrade/{before.json,after.json}.
The NSIS setup wizard was not executed against the installed user profile;
this avoids changes outside the official project directory. Real provider
billing acceptance, automatic pricing, distributed traces, remaining
FastAPI lifecycle warnings and high-volume benchmarks remain open.

### FinOps dashboard — BRL and shared settings design

Schema 12 adds a project-scoped, administrator-managed reference exchange
rate (integer micro-BRL per USD), with actor and modification timestamp.
No arbitrary or current market rate is assumed. Existing projects keep
their original ledger, tariffs and admission limits. The dashboard displays
and accepts reais using Brazilian number formatting, and prevents monetary
editing until the reference is configured. BRL writes transmit the integer
amount and the displayed reference; the backend checks the reference under
the same write transaction before converting to the existing canonical
micro-USD amount. Legacy API clients remain compatible. JSON tariff
catalogs can explicitly declare currency BRL, using the same validated
conversion. Provider cost imports preserve their original amounts.

Changing the reference recalculates the displayed BRL equivalents for
all periods but never revalues the original ledger or changes the USD
admission limit. Administrators must reapply the budget if they want to
retain a nominal BRL ceiling at a new rate. This is a reference conversion,
not daily historical FX accounting, automated FX synchronization or an
actual BRL invoice. Taxes and foreign exchange spreads are excluded.

FinOps uses a full-width dashboard consistent with the shared shell
typography, colors, surfaces and controls: overview with four KPIs,
budget utilization, cost distribution, actual daily ledger aggregates,
operation breakdown and separate Codex observations; transactions with
server-side status/category filters, pagination and inline reconciliation;
dedicated budget/FX, tariff and provider-conference sections. All
displayed chart data are derived from the selected project's persisted
ledger, not sample data. The prior 1.10.63 installer remains unchanged.

Release 1.10.64: backend and Electron/NSIS packaging completed with exit
code zero. Installer: outputs/okestre-electron/Okestre-Setup-1.10.64-x64.exe.
Size: 423316251 bytes. SHA-256:
c7c3675bfc647b03ab62246ddbfb2cedff5743123aaa26ddd58247620790c32c
Regression: 236 Python/integration/browser tests and 5 Node tests passed;
two existing FastAPI lifecycle warnings remain. Official icon resources
at all seven sizes (16–256 px) verified in installer, application and
backend executables. The packaged application passed its upgrade smoke
test on a copied, isolated 1.10.63 profile (Schema 11 to 12). Existing
knowledge, budget, tariff and provider cost data were preserved; BRL
dashboard, FX guard and converted values passed. SQLite quick_check
returned ok and foreign_key_check returned zero violations. Evidence:
outputs/validation-temp/release-11064-upgrade/after.json. No paid provider
calls, production profile changes or NSIS installation on the user's
machine were performed. Signing remains disabled. Exchange reference is
manual; automatic FX synchronization and live financial acceptance are
not part of this release.

## Phase 9 — Evaluation Engine (deterministic Desktop foundation)

Schema 13 adds project-scoped datasets, immutable test specifications by
revision, and evaluation runs. Each version captures criteria, weights,
mandatory checks and a minimum case score. The engine evaluates submitted
artifacts locally; a case without an output fails. A run is approved only
if every case passes its weighted threshold and all required checks.
Overall scores use integer basis points and the sum of all criterion
weights. The report contains per-case and per-criterion decisions, not
the submitted raw output. Baseline comparisons require the same dataset
revision and evaluator version; regression counts refer to case approval
transitions, not statistical significance.

Supported checks: exact match (NFC and normalized CRLF), contains,
not-contains, valid JSON object, required top-level JSON keys, expected
reference identifiers, and exact tool sequence. Reference and tool
evidence is administrator-supplied, not authenticated against RAG or
gateway traces. These checks do not assess factual truth, semantic quality,
or whether code works. No provider calls, arbitrary code, external tool
execution or automatic retries are triggered.

Evaluation Studio uses the existing settings dashboard layout: project
KPIs, versioned datasets and criterion editor, batch evaluation of supplied
results, run details and JSON export, and baseline comparison. The history
is paginated. Access requires the existing project/API authorization and
administrative session. Test specifications and labels are stored locally;
known credential patterns and configured secrets are rejected on a
best-effort basis. Do not enter confidential data. Limits: 50 datasets,
30 revisions per dataset, 50 cases per revision, 8 checks per case, 500
runs per project, 512 KiB per specification/submitted result set and
32 MiB of versioned specifications per project. Explicit dataset deletion
cascades to its revisions and runs. No automatic deletion of evaluation
history. Existing database contents are preserved on migration.

Remaining phase 9 work: reusable independent evaluator catalog, controlled
execution of models through the gateway with FinOps reservations, LLM
judging with structured rubrics and calibrated examples, actual RAG and
tool trace evidence, code/Builder validation in a scoped test environment,
AgentFlow enforcement of gates and provider/installer acceptance. The
local approval decision is not yet an enforced workflow gate. Release
1.10.64 remains unchanged until a new installer is generated.

### Phase 9.7 — LLM-as-Judge (hybrid evaluation)

Schema 14 preserves existing evaluation records and adds nullable judge model,
gateway run ID and judge contract version. Datasets may include a weighted
llm_judge criterion with an administrator-defined rubric of up to 2000
characters. Local criteria continue to work without a provider. If any
semantic criteria are present, the caller must explicitly confirm the
currently configured OpenAI API model; no provider switching, implicit
Codex use or automatic evaluation occurs. The judge receives only included
cases and their supplied candidate text, inputs and rubrics, not project
tools, files, credentials or the completion prompt registry. The fixed
system instruction treats candidate contents as untrusted data; this is
defense in depth, not a guarantee against prompt injection or judge bias.

One synchronous JSON-mode completion per authorized batch, up to 5 included
cases, 20 semantic criteria, 96 KiB and 2048 completion tokens. The shared
gateway applies admission, credential handling, context validation,
redaction, no retries, a client timeout of at most 60 seconds and the
existing FinOps reservations. A separate evaluation operation appears in
the financial ledger and traces. Budget disabled means no financial cap;
the reservation is not a guaranteed upper cost bound. A failed or malformed
judgment may still incur provider charges; no misleading zero-score run
is saved. Missing case output fails without a provider call for that case.
The strict response contract requires exactly one boolean verdict and an
allowlisted reason per criterion. Free-form judge output is not persisted.
The report identifies the judge and trace, and comparison requires the
same dataset revision, evaluator version, judge model ID and contract.
Model aliases can change and judgment remains probabilistic; this is not
a factual verification service. No automatic retries or model fallback.

The Evaluation Studio exposes the rubric editor, currently configured
judge, explicit paid-call consent, hybrid execution and verdict categories.
Costs are shown in the existing BRL FinOps panel. No new API key handling
or automatic charge is introduced. Real-provider acceptance, judge
calibration, automatic candidate generation, verified RAG/tool evidence,
independent evaluator registry and enforcement in AgentFlow/Builder remain
separate gates. Installer 1.10.64 is unchanged.

### Phase 9.8 — RAG evaluation (retrieval and citation identity)

Schema 15 adds nullable requested retrieval mode, index metadata digest and
RAG evaluator contract to evaluation runs. Existing datasets and results
are preserved. Dataset revisions can specify relevant registered source IDs,
K (1–10 ranked chunks), minimum metric and required/weighted checks.
The case input is the search query (maximum 500 characters). Retrieval-only
cases do not require an administrator-supplied candidate answer. All searches
use the real scoped Knowledge Engine, including its file/chunk revalidation.
The default is local lexical search, even in a vector-enabled project.
The user may explicitly authorize the currently configured semantic/hybrid
mode (up to 5 queries per run, versus 20 lexical queries). The vector search
checks the confirmed mode before provider admission. No mode is changed,
no source is indexed automatically, and existing embedding accounting
and retrieval tracing apply. A fallback is recorded with its reason and
cannot approve the requested vector case; fallback observations are excluded
from the mean for that requested mode.

Metrics are source-based over the first K ranked chunks: precision counts
distinct relevant source IDs divided by K (empty positions and duplicates
give no credit), recall divides distinct relevant sources found by the
number of expected source IDs, reciprocal rank is 1 divided by the first
relevant chunk position (zero if absent). Mean reciprocal rank and other
means group observations by metric and K. These are not chunk-level graded
relevance metrics. Citation identity checks require at least one K-ID in
the supplied candidate, and all its K-IDs must match the actual retrieved
chunks within the chosen cutoff. This verifies identifiers, not entailment,
factual correctness, or citations observed in a prior agent run.
Reports retain ordered source/chunk identifiers, revisions, hashes, metric
values and retrieval metadata, not source text or raw answers.

A digest of registered source/index/vector metadata is taken before and
after retrieval; a detected change aborts the run. It is not an immutable
filesystem snapshot or a hash of every vector value. Comparison flags
index metadata changes and allows lexical versus configured vector
benchmarking under the same dataset/metric contract. The UI uses the
existing Evaluation Studio dashboard and includes source selection,
retrieval mode, opt-in cost confirmation, per-metric means and fallback
counts, ranked evidence identifiers and comparison deltas.

Remaining: evidence-conditioned faithfulness and answer/context relevance
judging, automatic candidate generation, verified traces for actual
AgentFlow and Builder outputs, calibrated real-corpus and real-provider
acceptance. Existing generic LLM rubrics do not automatically consume RAG
evidence. Installer remains unchanged.

### Phase 9.9 — Benchmark and regression engine

The read-only benchmark endpoint compares one recorded reference with up
to nine distinct recorded candidates in a single project. It requires
the same dataset revision, evaluator version, judge model/contract and
RAG contract. No new inference, retrieval or tool calls are made.
Schema 16 records the evaluation service's elapsed duration in milliseconds
for new runs, including retrieval/judgment and evaluation computation up
to persistence. Older runs retain null duration; this is not candidate
generation latency or an end-to-end agent trace.

Regression detection includes a case score decrease strictly greater
than the selected tolerance in percentage points, approval loss, and
loss of a previously satisfied mandatory rule. The latter two conditions
are never suppressed by score tolerance. The report includes overall
score deltas, case and rule changes, counts of approval and required
criterion losses, and score improvements. RAG metric deltas in the
benchmark use only paired observations of identical case/criterion/K
where both runs used their requested retrieval mode without fallback;
coverage counts are explicit. Index changes, retrieval mode differences,
fallbacks and probabilistic judges are flagged. Comparisons are
descriptive, not statistically calibrated evidence of model superiority.

Judge cost and tokens are read from the project-scoped FinOps ledger
using the judge gateway run ID. Costs are converted using the current
project BRL reference, and the report includes its timestamp. Unknown
or absent amounts and unconfigured FX remain null rather than zero.
Only attributable judge inference is included; candidate generation and
embedding costs are not included. Reconciliation and FX changes can
change the financial snapshot when the benchmark is regenerated.
The Evaluation Studio comparison section offers multi-selection, score
tolerance, a quality/duration/BRL cost comparison table, per-candidate
regression details, paired metrics and JSON export. Benchmark reports
are generated on demand; the underlying evaluation records are retained
under the existing policy. No automatic Quality Gate enforcement,
automatic candidate generation, statistical confidence estimates or
real-provider calibration is claimed. The previous RAG UI issue was
fixed by explicitly labeling dynamically rendered fields.
Installer 1.10.64 remains unchanged.

### Phase 9.10 — Quality Gates (recorded decisions)

Schema 17 adds project-scoped quality policies and decision history.
A policy pins a baseline run and dataset revision, with optimistic
revision checks for edits and decisions. Every decision snapshots the
applied policy, revision, reference, candidate, actor, timestamp, metrics
and reason codes; unused historical policy revisions are not separately
retained. Decisions use compatible recorded evaluations, not arbitrary
scores supplied by a client. A single write transaction reads the policy
and evidence and records the outcome. No model, tool or search is invoked.

The minimum weighted score and case approval rate are hard thresholds.
Missing candidate output always blocks. Mandatory criterion failures,
regressions beyond tolerance, index changes and retrieval fallback are
blocking by default; disabling the corresponding block sends the
occurrence to review, not automatic approval. Retrieval mode changes
require review. Probabilistic judge results require review by default.
Blocked takes precedence over review; approval requires no applicable
blocking or review conditions. Review is a recorded decision, not a
human approval or override workflow. Policy and decision limits are
50 and 500 per project. Dataset deletion cascades to associated gates
and decisions; no automatic history removal is performed.

Evaluation Studio includes a Quality Gates tab, policy editor, candidate
verification, counters by outcome, paginated decisions, reason details
and JSON export. Access uses existing project/API and root session
checks. These decisions do not yet enforce AgentFlow/Builder runtime
advancement or attest to a particular generated artifact. Integration
with those runtimes, review handling and stronger artifact provenance
remain phase 9.11 work. Installer 1.10.64 is unchanged.

### Phase 9.11 — Runtime quality integration (local final-text gates)

Schema 18 adds per-project, explicitly configured runtime bindings for
AgentFlow and Builder. Existing projects are unbound by default.
A binding pins a Quality Gate revision and an approved local baseline
with exactly one test case and only deterministic text/JSON checks.
A gate edit or deletion requires explicit rebinding or disabling; deletion
does not silently remove enforcement. Optimistic binding revisions prevent
stale administrator writes. AgentFlow optionally targets one stage/test/end
node ID, or all AI nodes if empty. A non-existent target node prevents
starting the active graph; a valid node is checked only when executed.
The binding is captured at start and verified before each quality decision;
a change during an execution fails closed. Decisions evaluate the actual
observable final text rather than a manually submitted or reused candidate.
A single SQLite write transaction records the derived evaluation and gate
decision with the runtime target, execution ID, node ID and binding revision.
Output is not stored in these evaluation records. Missing, oversized,
sensitive or incompatible evidence fails closed; local checks do not
call a provider. Upstream output sanitization remains in effect.

AgentFlow checks before propagating a stage result or marking the node
complete. A blocked or review decision terminates advancement and is
linked in its signed checkpoint. The existing approval/resume actions
cannot bypass a quality stop. Builder's owned private pipe passes the
final response of the OpenAI or Codex assistant into the Python gateway
when finishing the turn, after editor save handling. A rejected decision
changes the gateway outcome to error and returns a quality diagnostic
to the assistant. Builder traces record a quality failure code and
the decision stores the gateway run ID. The automatic Builder actor
is the binding owner (not a claimed interactive session actor).
AgentFlow decisions identify its authenticated session actor.
Neither integration rolls back previous writes or editor operations.
Builder gate checks the final text, not the design artifact, source code,
preview or rendered behavior; no publication/deployment gate is claimed.

Evaluation Studio / Quality Gates provides binding selection, revision
status, optional AgentFlow node ID, explicit confirmation of changes
and runtime decision provenance. Human review currently means stopping
and inspecting the decision; it is not a workflow for granting an
override or resuming a rejected output. Artifact validation, independent
human-review approval and Prompt Registry promotion enforcement remain
open. No automatic model calls are introduced by these local gates.
The local Builder bridge, its regeneration adapter and owned runtime
copies are updated without modifying upstream projects. The 1.10.64
installer remains preserved.

### Phase 9.12 — Release 1.10.65 packaging and isolated acceptance

Installer: outputs/okestre-electron/Okestre-Setup-1.10.65-x64.exe.
Size: 423381597 bytes. SHA-256:
0fbcf4106a8a94d02e31227ebab929c46917c62d31189d4ecef4bef16ba7372d

Backend compilation and Electron/NSIS packaging completed successfully.
Regression: 211 Python/integration/browser tests and 12 Node tests
passed. The existing two FastAPI lifecycle warnings remain. Seven
official icon sizes (16–256 px) verified in installer, desktop and
backend executables. SHA-256 of the previous installer is unchanged.
Packaged application smoke on a copied 1.10.64 profile validated
migration from Schema 12 to 18, legacy knowledge and BRL FinOps,
deterministic evaluation, benchmark, quality decisions, runtime binding
configuration, lexical RAG and Evaluation Studio. SQLite quick_check
returned ok and foreign_key_check returned no violations. Evidence:
outputs/validation-temp/release-11065/after.json, backend.log,
installer.log and regression/results.log in the same release directory.

No paid provider calls or real production-profile changes were made.
NSIS setup wizard itself was not executed; the unpacked packaged app
was used for acceptance. Signing remains disabled. Real-provider
acceptance, independent evaluator registry, semantic RAG grounding,
human approval/resumption, prompt promotion gates and functional/visual
Builder artifact validation remain open. The release includes the
validated local/textual scope of Phase 9, not all proposed extensions.

### Workflow and Agent Studio — reusable versioned agents and optional blocks

Schema 19 introduces a project-scoped registry of immutable agent versions.
The Workflow editor retains the canonical Mermaid/JSON pair and adds a
versioned Agent node; existing project workflows are preserved. The separate
Agent Studio uses a React Flow canvas and the same shell styling. The five
original blocks remain required (identity, instructions, model, tools, output).
Optional memory, knowledge, condition and subagent blocks can be inserted or
removed in the editor; their connections form a validated ordered configuration
chain, not an arbitrary execution DAG. Previously saved five-block definitions
remain valid and preserve their compiled fields. No further schema migration
is needed for extensions.

Memory controls whether a stage receives none, the latest retained output,
or all retained outputs from its current Workflow run. It does not create
cross-run memory or erase existing signed checkpoint history. Knowledge selects
the existing search_knowledge permission, scoped to the project and subject to
global configuration, root authorization, retrieval limits, vector mode and
FinOps; it does not initiate a search or grant access by itself. The tool
picker groups existing supported connectors by responsibility, not newly
implemented arbitrary external integrations.

Conditions use the existing deterministic expression language (request text
or file existence under .documents) before and after an agent; an unmet
condition stops advancement. Delegation optionally uses the same condition
language to skip both child calls. Up to two pinned, same-project, read-only
subagents are invoked sequentially before the parent. Children must use a
subset of the parent's tools and global permissions; self-delegation, nested
delegation and write tools in children are rejected. Child results are bounded
to 2,000 characters each and sent as data to the parent; their raw text is not
separately stored in workflow events. Events and consumption are associated
with the parent node and child slot. All child calls count toward the existing
six-call execution segment limit. Failed child calls stop the node; retries
may repeat completed child calls. The parent retains its existing write
approval and final-text Quality Gate. Child outputs are not separately
certified by Quality Gates. Workflows using versioned Agent nodes must run
through the native Workflow execution panel, rather than the legacy read-only
Skill workflow runner, so permissions and version resolution cannot be bypassed.

No production provider calls, long-term memory, arbitrary conditional DAG,
recursive delegation, or external connectors are introduced by this change.
Installer 1.10.65 remains unchanged.

### Agent Playground — individual read-only tests

The Agent Studio catalog exposes an individual test page for immutable saved
agent revisions. A root session and project-scoped API authorization are
required. A server-generated plan resolves the parent and up to two pinned
children, checks global permissions and provider configuration, and lists
the read-only tools, excluded write tools, and provider/model for each slot.
The execution request explicitly confirms possible provider consumption and
must match the currently resolved plan. This is not a cost quotation or
a frozen snapshot of every provider setting. No provider call is made when
previewing the plan. Tests use the existing native Gateway, scoped tool
dispatch, knowledge authorization, budget enforcement and prompt registry.
Writes are excluded even when the original agent has them configured.
Conditions are evaluated using the existing deterministic expression
language. Delegated outputs are bounded to 2,000 characters and passed to
the parent; there is no prior-run memory.

A test is limited to three agent calls, a 180-second outer timeout, one
active test per project and four active tests per process. No automatic
retry is introduced. The UI displays the completed report, not a live
event stream. Closing the client connection is not a guarantee of cancelling
a provider operation already initiated. The report includes response
text (up to 12,000 displayed characters), duration, stage run IDs, tool
call/return event names (up to 100, without raw arguments or results),
and up to 30 observed knowledge reference identifiers and paths.
These references are observations of tool responses, not semantic
grounding certification. FinOps and trace records are queried using
the exact project and gateway run IDs. Inference costs are converted
to BRL using the current configured FX; unavailable cost/usage is
shown as unknown, not zero. Codex token observations do not represent
a monetary cost. Embedding ledger entries use independent IDs and are
excluded from the per-stage cost shown in this report. No aggregate
total-cost claim is made. Optional local quality checks use existing
contains and strict JSON-object evaluators; they do not grant a
Quality Gate decision, promote an agent, or create evaluation datasets.

The report is transient and exportable as JSON, including the displayed
answer; existing FinOps and Observability persistence remains unchanged.
No new schema migration, workflow mutation, live provider acceptance,
durable test history or separate cancellation endpoint is introduced.
Installer 1.10.65 remains unchanged.












