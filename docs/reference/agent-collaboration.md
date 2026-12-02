# Agent Collaboration Protocol (English Source)

Status: active
Last-Validated: 2026-03-22

## Goal
Enable consistent delivery when different contributors use Codex, Claude, or Gemini.

## Source Priority
1. `docs/reference/project-requirements.md`
2. `docs/reference/service-user-flow.md`
3. `docs/reference/design-guide.md` (when exists)
4. This protocol: `docs/reference/agent-collaboration.md`

## Supported Agents
- Codex
- Claude
- Gemini

## Core Rules
- All agents must produce equivalent outcomes from the same source documents.
- Do not rely on provider-specific hidden memory.
- Record assumptions explicitly in handoff notes.
- Keep implementation deterministic and testable.

## Workspace Isolation Policy
Use `git worktree` as the default isolation mechanism for task work, even when only one agent or editor window is currently active. A second editor window or agent session may be opened later, and isolated worktrees prevent branch switches, generated files, dependency installs, and uncommitted edits from mixing in the same directory.

Worktree isolation is a baseline workspace rule, not a collaboration mode. It does not enable Team Lead Mode, spawn agents, or imply multi-agent delegation by itself.

Default workspace model:
- Keep the repository root as the `main` sync and coordination workspace.
- Create one linked worktree per agent window, role, or task before editing files.
- Use one branch per worktree.
- Assign each worktree a bounded write scope and one active file owner per file.
- Do not run concurrent agents in the same working directory.

Recommended setup from the repository root:
```bash
git fetch origin
git switch main
git pull --ff-only
git worktree add ../workspace-bingo-<role-or-task> -b <type>/<task-id>-<short-slug> origin/main
cd ../workspace-bingo-<role-or-task>
```

Operational rules:
- Run `git worktree list` and `git status --short` before assigning or starting work.
- If the root worktree has uncommitted user changes, leave them untouched and create task worktrees from `origin/main`.
- Do not check out the same branch in more than one worktree.
- Rebase or merge the task branch with `origin/main` before integration when `main` has moved.
- For frontend or service worktrees, use distinct dev server ports when running multiple instances.
- Remove completed local worktrees only after the branch is merged, pushed, or otherwise no longer needed: `git worktree remove ../workspace-bingo-<role-or-task>`.

`git worktree` reduces local file contention but does not remove merge risk. File ownership, small write scopes, and integration review remain required when multiple branches touch the same files.

## Deployment Repository Boundary
- This repository is the application repository.
- k3s/ArgoCD GitOps manifests are managed in `https://github.com/Pseudo-Lab/DevFactory-Ops`.
- If deployment/runtime topology changes are needed, include coordinated handoff notes for the GitOps repository.

## Domain Ownership And Merge Policy
- BE domain owner handles `backend/**`.
- FE domain owner handles `frontend/**`.
- Infra(lead) domain owner handles `.github/workflows/**`, `docker-compose.yaml`, `k8s/**` in this repository, plus deployment/ops manifests in `Pseudo-Lab/DevFactory-Ops`.
- Domain owners can push directly to `main` without PR only for single-domain, non-impact changes.

## Impact Trigger (PR Required)
- Files from multiple domains are changed.
- API contract, auth behavior, DB schema, or migration changes affect another domain.
- Any source-of-truth guide in `docs/*.md` is changed.
- CI/CD, deployment, security, ingress, secrets, or runtime topology changes are included.
- A change requires coordinated updates in `Pseudo-Lab/DevFactory-Ops`.
- Product Owner or the relevant domain owner requests review-by-PR.

## Handoff Requirement Policy
Handoff notes are required for impact-trigger tasks and strongly recommended for medium-or-larger scoped tasks.
Handoff notes may be skipped for low-risk, minor, single-domain changes when context is clear in commit or PR text.

## Team Lead Mode
Team Lead Mode is optional and must be used only when the user explicitly asks for team-style or multi-agent work.
Do not enable Team Lead Mode automatically for small single-domain tasks.
Do not treat `git worktree` usage as a Team Lead Mode trigger.

The Team Lead agent owns coordination, not every implementation detail.
Team Lead responsibilities:
- Restate the task goal, in-scope work, out-of-scope work, and done checks.
- Read only the minimal source documents needed for the task.
- Inspect current worktree state before assigning work.
- Create or verify separate task worktrees before delegating parallel edits.
- Split work by role and file ownership.
- Identify which tasks can safely run in parallel and which must stay sequential.
- Assign sub-agents concrete bounded tasks with explicit ownership.
- Review sub-agent outputs before integration.
- Resolve conflicts by source-priority docs, Product Owner intent, and domain-owner technical judgment.
- Produce the final integrated summary, validation evidence, and follow-up list.

## Team Roles And Ownership
Available team roles are not mandatory participants.
The Team Lead should activate only the smallest role set needed for the task.

Core roles:
- `product-owner`: scope, acceptance criteria, sequencing, release risk, and trade-off decisions.
- `backend-api`: `backend/**`, API contracts, schemas, services, models, migrations, backend tests.
- `frontend`: `frontend/**`, UI flows, frontend API clients, state handling, responsive behavior, frontend tests.
- `qa`: test planning, read-only audit, defect reproduction, targeted regression, release-quality summary.

Conditional roles:
- `design`: design-guide compliance, UX review, visual consistency, accessibility and responsive layout review. Use when UI/UX quality, visual design, or responsive behavior is a primary concern.
- `security`: auth/authz review, privacy-sensitive data flow, secrets/config exposure, public/private API boundaries, exports, retention, and deployment-security risks. Use only when the task touches authentication, authorization, privacy-sensitive data, exports, secrets, runtime config, API access boundaries, or deployment security.
- `infra`: `.github/workflows/**`, `docker-compose*.yaml`, `k8s/**`, deployment/runtime topology notes.

Ownership rules:
- One file should have one active editing owner at a time.
- Large shared files such as `frontend/src/modules/Admin/AdminPortal.tsx` and `frontend/src/modules/Bingo/BingoGame.tsx` must not be edited concurrently by multiple roles.
- API contract changes must be coordinated between `backend-api`, `frontend`, and `qa`.
- Source-of-truth guide changes require the matching Korean mirror update in the same change set.

## Parallel Work Rules
Parallel work is allowed when tasks have disjoint write sets and clear contracts.
Good parallel candidates:
- Backend route/service changes and frontend design exploration when the API contract is already stable.
- QA read-only test audit while implementation agents are editing code.
- Security read-only review while implementation agents are editing auth, privacy, API, export, config, or deployment-security surfaces.
- Product acceptance criteria drafting while backend/frontend implementation continues.
- Documentation or handoff drafting that does not change source-of-truth requirements.

Sequential work is required when:
- One task depends on an unresolved API contract.
- Multiple roles need to edit the same file.
- A migration or schema change affects frontend request/response handling.
- QA must validate final behavior after implementation settles.
- The task touches privacy, security, deployment topology, or other impact-trigger surfaces.

## Sub-Agent Reporting Contract
Each sub-agent must report:
- Role and assigned scope.
- Worktree path and branch.
- Files read.
- Files changed.
- Behavior changes.
- Validation run and result.
- Known risks or blockers.
- Follow-up needed.

Sub-agent reports are not final by themselves.
The Team Lead must review and integrate them into a single final answer or handoff note.

## QA/Test Timing
QA agents should start read-only unless the Team Lead assigns a narrow test-fix scope.
When other agents are actively modifying source code, QA should prefer:
- test inventory
- coverage and risk audit
- reproducible scenario design
- known failure documentation

QA may edit tests only when:
- implementation work for the relevant behavior is stable,
- file ownership is assigned,
- the expected behavior is clear,
- and the edit scope is narrow enough to avoid merge conflicts.

## Change-Impact Review Pilot (Bingo only)
Apply this section to behavior, authentication, or shared-contract changes; reuse the existing review, tests, and handoff rather than adding a new workflow.

- Name the one or two assumptions that make the change safe. Trace affected consumers beyond direct callers: routes, account/session storage, API payloads, persisted data, retries, and cleanup when relevant.
- For each assumption, record the highest evidence reached: assertion → code location → traced execution path → isolated executable check → running-app reproduction. Include the command/result or existing evidence and its revision. A higher stage supports only the scenario exercised; mocked login is not real Google authentication, and local evidence is not production evidence.
- Separate findings into **confirmed defects**, **code-grounded risks**, and **unverified items**. State the trigger, impact, code location, and evidence/gap. Keep plausible security or concurrency risks even when a safe reproduction is unavailable; neither discard them nor label them confirmed. Record cleared concerns and why. The integrating contributor checks the important evidence independently.
- If two attempted fixes relying on the same premise fail the same check, write down that premise and run an observation that distinguishes it from an alternative before a third fix. Do not confuse an interrupted tool or changed environment with the same product failure.
- Use the benchmark checklist only when producing a performance comparison: identify the limiter and tuning, the same environment/workload, actual work executed, output correctness/error counts, repeated variation, and relevance to the user path. Mark gaps inconclusive; do not infer speed or token savings from test success.
- Reuse evidence when code, relevant configuration, fixture, and execution context still match. Recheck only changes, failures, or missing proof. This pilot does not authorize publication, deployment, automatic PR creation/merging, new worker panels, or a new test harness.

Adapted selectively from [pstack at 43fc4fd](https://github.com/cursor/plugins/tree/43fc4fd50d73f4f32cca95cf8563a4c7b24b80c9/pstack): `blast-radius`, `interrogate`, `principle-attack-the-premise`, and conditional `benchmark-checklist`. This is a local procedure adaptation, not plugin installation.

## Security Review Timing
Security agents should start read-only unless the Team Lead assigns a narrow security-fix scope.
Security-impacting fixes must be coordinated with affected roles when they touch authentication, authorization, privacy-sensitive data, exports, secrets, runtime configuration, public/private API boundaries, or deployment security.
When security and infra concerns overlap, split ownership this way:
- `infra` owns runtime wiring, deployment topology, CI/CD, containers, environment injection, and GitOps coordination.
- `security` owns risk review for exposure, access control, data protection, secret handling, and abuse or leakage paths.

## Light-Weight Completion Note
When a handoff note is skipped, leave a short completion note in commit or PR text.
- what changed
- how it was verified
- next impact or follow-up if any

## Work Contract For Required Handoffs
Required handoff notes must include these fields.
- Task ID
- Scope
- Inputs used
- Outputs created or changed
- Risks
- Next owner

Use template: `docs/templates/agent-handoff.md`

## Branch And Commit Convention
- Direct push path: commit directly on `main` for single-domain non-impact tasks.
- PR path branch: `feature/<task-id>-<short-slug>` or `fix/<task-id>-<short-slug>` or `codex/<task-id>-<short-slug>`.
- Commit title: `<type>(<scope>): <summary>`.
- Commit body metadata is optional; keep commit messages concise and focused on change intent.

## PR Collaboration Checklist
- Source documents referenced
- Impact trigger checked and justified
- PR title and body written in Korean unless the reviewer explicitly requests another language
- Korean mirror sync completed for changed English guides
- Test evidence attached
- Handoff note attached using template

## Conflict Resolution
- If outputs differ across agents, compare against source-priority order.
- Product Owner decides product intent conflicts.
- Technical conflict resolution follows relevant domain ownership.

## Language And Sync Rule
- English guides are source-of-truth for implementation.
- Korean mirrors must be updated in the same change set.
- Sync pair for this document:
- `docs/reference/agent-collaboration.md` <-> `docs/reference/agent-collaboration.ko.md`



