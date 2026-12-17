# GitHub Issues

Use `gh` for issues and specs. Before the first issue creation in a session,
verify `gh repo view --json nameWithOwner` returns `abloom12/fullstack-ts-starter`.
If it differs, confirm the target with the user.

**PRs as a request surface: no.**

## Common operations

- Publish with `gh issue create --title "..." --body-file -` using stdin.
- Fetch with `gh issue view <n> --json number,title,body,labels,comments`.
- List with `gh issue list --state open` and filter with `--label` as needed.
- Apply or remove labels with `gh issue edit <n> --add-label` or `--remove-label` followed by the label name.
- Explain the resolution with `gh issue comment <n> --body "..."` before `gh issue close <n>`.

## Relationships

Link children with `gh issue edit <parent> --add-sub-issue <child>`.
Record blockers with `gh issue edit <child> --add-blocked-by <blocker>`.
If unavailable, add `Part of #<parent>` and `Blocked by: #<n>` lines as needed
at the top of the child body and list children in the parent task list.
Work can start once all blockers are closed.

## Wayfinder

Use a `wayfinder:map` issue with Notes, Decisions so far, and Fog sections.
Label children `wayfinder:<type>` using research, prototype, grilling, or task.
Choose the first open, unassigned child in map order with no open blockers.
Claim it with `gh issue edit <n> --add-assignee @me` before starting.
Comment with the answer, close the child, then summarize and link it under Decisions so far.
