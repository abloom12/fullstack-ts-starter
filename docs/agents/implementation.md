# Testing seams for tickets

Read the ticket and the **Testing Decisions** in its linked spec, if any.
Match each behavior you plan to test to a public interface (seam) the user
approved for that behavior. Before starting TDD, write one line per seam in
your implementation plan. Cite the decision, name the interface and state
what you'll verify and what the test will miss.

The user's approval in the spec satisfies the [TDD skill's seam
confirmation](../../.agents/skills/tdd/SKILL.md#seams-where-tests-go) for
every ticket within that scope. Proceed without asking again.

If approval is missing or ambiguous, or the proposed seam differs materially
from the approved one, ask the user a short question naming the proposed
interface and its coverage. Wait for confirmation before writing tests
there. You can continue at approved seams.

For red, green and refactoring, follow the TDD skill's
[rules of the loop](../../.agents/skills/tdd/SKILL.md#rules-of-the-loop).

## Example

Suppose the user approved only the HTTP API for testing profile edits.

- **Record and proceed.** “Under the spec's Testing Decisions for the
  [profile HTTP API](../../apps/server/src/profile.integration.test.ts),
  I'll verify that `profile.update` rejects a blank name and `profile.get`
  still returns the saved name. This misses how the form displays errors.”
- **Ask first.** “May I also test the web form to check that submitting a
  blank name shows an inline error? This covers UI feedback but misses
  server validation.”
