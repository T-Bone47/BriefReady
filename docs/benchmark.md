# Local review benchmark

Run `npm --prefix server run benchmark` from the repository root after installing server dependencies. [Inputs and expected results](../server/tests/cases.ts) and the [scoring code](../server/tests/benchmark.ts) are included. The workflow runs this check on each push and pull request.

## What the results mean

These 200 synthetic cases are regression tests. Their labels have not been independently reviewed by a human. The examples were used during development, including to fix a case where “login page” obscured a separate login exclusion. A passing score only describes this set. It cannot establish real-world accuracy, language coverage, or provider quality.

| Group | Local result | What counts as a pass |
| --- | ---: | --- |
| Clear requests | 15/15 | All confirmed field names and literal quotes match the expected set. |
| Ambiguity | 15/15 | The target remains unclear and is absent from confirmed facts. |
| Missing decisions | 15/15 | The named decision remains open, even when only partially answered. |
| Conflicting messages | 15/15 | After accepting the follow-up, the exact expected conflict category appears, or none for the four controls. |
| Scope revisions | 15/15 | The expected category and change type appear. The two unchanged controls allow no other changes. |
| Informal English and Hinglish | 10/10 | The target quote has the expected status. |
| Feature dependencies | 10/10 | The exact set of dependent features is held for review, including three cases with none. |
| Unsupported claims | 5/5 | The provider parser blocks an injected absent quote and keeps it out of the brief. |
| Feature replacements | 8/8 | The replacement becomes active after approval and undo restores the old feature, or ambiguous changes remain open. |
| Relative deadlines | 9/9 | A full anchor and calendar offset yield the expected date and source quote. Incomplete instructions require review. |
| Unmatched instructions | 6/6 | Unmatched wording remains a critical review item, including in partially understood messages. |
| Ambiguous references | 6/6 | No feature disappears until a target is selected. Undo restores it. |
| Commercial terms | 10/10 | The target budget or payment schedule matches the expected field, including one tentative amount. |
| Scope risk | 6/6 | The expected impact warning appears, or no warning for a repeat or a swap. The combined scenario also checks the earlier date, budget, dashboard and login dispute. |
| Project files | 5/5 | Two round trips preserve the data. Unknown versions, damaged spans and unexpected keys are rejected. |
| Unapproved amounts and payment terms | 20/20 | Check the exact amount or milestone in intake and follow-up. Accepting an unclear answer must leave the field unresolved. |
| Conditional commitments | 18/18 | Check that dependent features, platforms and dates stay unclear in both paths and outside the brief. |
| Explicit commitments | 12/12 | Positive controls check both paths, including clear facts adjacent to conditional clauses. |

The clear cases yielded 40 matching field/quote pairs out of 40 predicted (precision) and 40 expected (recall). Across scored results, 329 of 329 active quotes matched their original or reply text at the recorded offsets. The quote count omits blocked, retired and resolved items and excludes the separate revision text in comparison cases. An exact match proves that words occurred. Interpretation still requires review.

The runner reports mean in-process time per case on each execution. Timing varies by machine. The benchmark excludes network latency, live provider quality, page rendering and human review.

Use the [independent validation kit](validation/README.md) for separate human observations. Three sessions remain pending.

## Independent review protocol

Before citing a human evaluation, have a teammate read the inputs without seeing the predictions, record expected decisions and quote boundaries, and document disagreements. Keep a separate set of consented, de-identified examples unseen during development. Report scores for that set separately, along with its size and any missed or falsely confirmed commitments.
