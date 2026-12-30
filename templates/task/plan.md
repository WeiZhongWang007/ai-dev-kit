# Technical Plan: {{TITLE}} ({{TASK_ID}})

<!-- Required for medium and large tasks (optional for small tasks). Keep focused on technical implementation, contracts, and risk. -->

- Task ID: `{{TASK_ID}}`
- Based on Goal: `goal.md`
- Plan Summary: `<TODO: 1-2 sentences describing the technical approach>`

## 1. Architecture & Data Flow

<TODO: Key components, read/write paths, and state transitions.>

## 2. Reuse & Impacted Files / Repos

| Repo / Module | Change Summary | Reuse Check |
|-|-|-|
| `<TODO>` | `<TODO>` | `<TODO: reused existing X / why new>` |

## 3. Shared Contracts & Edge Cases

- API / Schema / CLI Contract: `<TODO or N/A>`
- Boundary & Failure Handling:
  - Empty / invalid input: `<TODO>`
  - Concurrency / idempotency: `<TODO>`
  - Error recovery / fallback: `<TODO>`

## 4. Test Matrix (Mapped to AC)

| AC ID | Test Type | Test Location / Command | Expected Result |
|-|-|-|-|
| AC-01 | unit / e2e / manual | `<TODO>` | `<TODO>` |
| AC-02 | unit / e2e / manual | `<TODO>` | `<TODO>` |

## 5. Risks & Rollback

- Main Risks: `<TODO>`
- Rollback Plan: `<TODO: feature flag / git revert / migration rollback>`
