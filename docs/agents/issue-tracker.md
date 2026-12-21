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

Wait for all blockers to close outside a coordinated spec build. This
includes standalone `/implement` tickets and Wayfinder.

## Coordinated spec builds

For `/implement-spec`, the coordinator owns the integration branch and
issue closure. Keep the spec and tickets open through final verification.
This guide overrides the closing instructions in `/implement-spec` steps
3 and 8. Use plain issue references in commits and any requested draft
PR to avoid automatic closure. Follow the same tracker closure procedure
with or without a PR.

### Integrated — schedule dependents

Create the integration branch once and reuse it on resume. Record its
starting SHA for review. Have the merger record each ticket in the branch
history with a dedicated merge commit. For example, for ticket #41 run

```sh
git switch spec-40
git merge --no-ff -m "Integrate #41 for spec #40" worker-41
git rev-parse HEAD
```

The merge commit's full SHA is the ticket's integration record. Before
dispatching workers, after each merge and on resume, rebuild the list
from `git log --first-parent --merges --format='%H %s' spec-40`. Match
the ticket and spec in the subject and check each recorded SHA with
`git merge-base --is-ancestor <sha> spec-40`.
Only exit 0 counts. A worker commit alone, a missing record or a failed
ancestry check cannot unblock work.

A revert preserves ancestry. Before counting a merge, inspect subsequent
changes with `git log --first-parent -p <sha>..spec-40`. If the work was
reverted, keep dependents blocked until a later commit restores it.
Confirm the restoration against the ticket criteria at the current tip.

Skip integrated tickets even when open. Resume existing workers instead
of dispatching duplicates. Start a new worker on the integration tip when
every prerequisite in this build is integrated and every external blocker
is closed.

### Verified — resolve issues

Once all tickets are integrated, record the integration tip's full SHA.
Before review, before final verification and before recording success,
confirm `git rev-parse HEAD` matches that SHA and
`git status --porcelain --untracked-files=all` prints nothing in the
integration working tree.

Run `/code-review` from the starting SHA, then the
[final checks](../development.md#reproduce-ci-locally) and spec acceptance
checks. Keep issues open if any finding remains, any check fails or is
incomplete, the tree becomes dirty or HEAD changes. Commit and integrate
fixes, record the new tip and repeat review and verification.

Record success against the SHA with evidence of all three clean-tree and
HEAD checks. On resume, reuse passing results only if they include that
evidence and the integration working tree is still clean at the same SHA.
Otherwise repeat review and verification.

After verification, process tickets in dependency order, then the spec.
For each, read `gh issue view <n> --json state,comments`. Skip closed
issues. Follow [Common operations](#common-operations) and include the
resolution, verified SHA and a stable marker such as
`<!-- resolved:spec-40:issue-41 -->` in the comment. After an interruption,
re-read state and comments. If the marker exists, update that comment in
place if the verified SHA or resolution changed, then retry the close
without posting another comment.

### Published — report where the work landed

Report the branch and verified SHA separately from issue state. Say
**local only** if unpublished, **pushed** if the remote branch contains
the result, or **merged into the default branch** once confirmed there.
Check current remote refs or the merged PR. Report unknown status if
remote evidence is unavailable.

### Two-ticket walkthrough

1. In spec #40, #42 depends on #41. Both are open. A commit on
   `worker-41` leaves #42 blocked. Merge as above and start #42.
2. Resume with both issues open. Recover #41 from the log, continue
   the existing #42 worker and merge it. A review finding leaves both
   open with zero resolution comments. A failed check after the fix does too.
3. After review and checks pass, comment on #41 and interrupt before
   closing. Resume at the verified tip. Close #41 using its existing
   comment, then comment and close #42 and the spec. A subsequent resume
   starts no workers and posts no comments.

## Wayfinder

Use a `wayfinder:map` issue with Notes, Decisions so far, and Fog sections.
Label children `wayfinder:<type>` using research, prototype, grilling, or task.
Choose the first open, unassigned child in map order with no open blockers.
Claim it with `gh issue edit <n> --add-assignee @me` before starting.
Comment with the answer, close the child, then summarize and link it under Decisions so far.
