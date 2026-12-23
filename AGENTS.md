# Fullstack TypeScript Starter

This repository is a reusable, opinionated full-stack TypeScript
starter kit, not a product application.

## Principles

- Keep the scaffold minimal and production-ready.
- Include capabilities shared across projects; leave
  application-specific business logic to downstream projects.
- Prefer sensible defaults over configuration options.
- Keep setup reproducible from a fresh clone.
- Keep configuration portable across repositories.
- Introduce dependencies and abstractions only when justified
  by a concrete need.

## Agent skills

### Issue tracker

Track issues and specs in GitHub Issues. Read `docs/agents/issue-tracker.md`
before creating or closing issues, checking blockers, or starting or
resuming a spec build.

### Ticket implementation

Before starting TDD on any ticket, follow the
[testing seam guidance](docs/agents/implementation.md).

### Triage labels

Use the five default triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Before exploring the codebase, read the single-context guide in `docs/agents/domain.md`.

### Parallel development

Use the [worktree workflow](docs/development.md#parallel-git-worktrees)
before running setup or tests in a linked worktree. Clean up its services
before removing the worktree.
