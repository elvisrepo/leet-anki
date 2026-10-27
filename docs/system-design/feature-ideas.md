The app now has strong coverage: coding practice, spaced reviews, system design, behavioral prep, study materials, linked notes, recordings, and AI feedback.

After reviewing the routes, editors, data models, and documentation, I think the biggest opportunity is **connecting feedback to what you practice next**. These would be my priorities:

| Priority | Addition | How it would work |
|---|---|---|
| **1** | **Mistakes and follow-up practice** | After an attempt, capture specific mistakes: missed edge case, wrong complexity, weak explanation. Link each to a problem or note, then revisit it during reviews. AI feedback could suggest entries for you to accept. |
| **2** | **Active recall for Study and Notes** | Select a passage or highlight → **Create recall question**. For DDIA: “When would you choose a leaderless replication model?” Hide the answer, recall it, reveal it, and rate your confidence. |
| **3** | **Structured test cases in Solve** | Add input, expected output, and actual output rows. Run examples and your own edge cases together, and save their results with the attempt. This would also give AI reviews actual execution evidence. |
| **4** | **Compare attempts** | Choose two attempts and see code changes side by side, their sketches, elapsed times, and feedback. Particularly useful for seeing whether a second solution actually improved. |
| **5** | **Note version history** | Browse and restore earlier saved versions of notes, journals, and study notes—including drawings. This extends the existing draft recovery, conflict handling, and Trash. |
| **6** | **Recording bookmarks** | While replaying, mark moments such as “found the approach,” “got stuck,” or “missed this case.” Add a short reflection and jump back to that timestamp later. |
| **7** | **Reusable notebook templates** | Save a collection of blocks as a template: DDIA chapter review, algorithm explanation, system-design trade-offs, or weekly reflection. Behavioral prep already has starting templates; extend that convenience to the other editors. |

A few concrete examples make the value clearer:

**Mistake → targeted review**

You finish Two Sum and record: “Checked the complement after inserting the current element.” That becomes a linked learning point. During the next review, the app asks you to explain the ordering before opening the editor. You can track whether the same mistake recurs.

**Reading → recall**

While studying DDIA, you highlight a passage about replication and create a question linked to that exact source. Your review queue can then include short conceptual questions alongside coding problems. For scheduling these cards, we could integrate the existing [TypeScript FSRS library](https://github.com/open-spaced-repetition/ts-fsrs).

**Attempt → visible improvement**

Compare your first and third Contains Duplicate attempts: code diff, complexity explanation, time, and your saved mistakes. That gives the existing history more purpose.

I would keep these inside **Review, Study, Notes, and Attempt History**, preserving the compact dashboard.

**My first pick is mistakes and follow-up practice.** It uses information we already collect and makes both attempt history and AI feedback more actionable. After that, I’d add active recall for Study.
