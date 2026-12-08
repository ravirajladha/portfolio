---
title: Locks that guide, not walls: redesigning unlocks in my learning app
date: 2026-12-08
tag: Product
minutes: 6
summary: Epoch made you pass 16 Python subjects before you could even see Machine Learning. Here is the unlock rule I replaced it with, and the test that proved nobody lost anything.
---

[Epoch](/epoch) is a revision app for people learning AI/ML alongside a job. Its questions are arranged as a ladder: Python and data tools at the bottom, then ML, deep learning, transformers, LLM engineering and shipping. Climbing should feel earned, so stages were locked.

This week I looked at what that lock actually asked of someone, and it was a wall.

## The old rule

A stage opened when you averaged **60% on Levels 1 and 2 of every subject in the stage before it**, and the check chained all the way down. Stage 0 alone has 16 subjects: Python basics through Pandas and plotting. So a backend developer who already writes Python every day had to answer about 320 questions before the app would even *show* them Machine Learning.

That is exactly the person Epoch is for. A wall is how you lose them in the first session.

## What a good lock does

I wrote down what a lock should do before writing any code:

1. **Point the way.** Tell me what to do next, in numbers ("2 of 3 subjects, 1 so far"), not just "locked".
2. **Let people who already know it skip ahead.** A placement test beats a grind.
3. **Never take anything away.** Whatever someone had open yesterday must still be open after the update.
4. **Stay derived.** Unlocks are never stored. They are recomputed from best scores, so two phones can't disagree.

## The new rule

- **Stages 0, 1 and 2 are always open**, and so are Levels 1 and 2 of every subject. You can browse the whole bottom half of the ladder on day one.
- **A later stage opens from the stage just before it.** There is no chain back to the start. There are three ways in:
  - Pass Level 1 (60%) in **half** of that stage's subjects. The share is an admin setting, so I can tighten it without a release.
  - Score 70% on a **Skip test**: 10 mixed Level 1-2 questions drawn round-robin from that stage's subjects.
  - Meet the old average rule, but on the previous stage only.
- **Expert still has to be earned:** Level 3 needs 70% on Level 2, and Level 4 needs 70% on Level 3.

The Skip test is an ordinary quiz attempt with a special subject name (`skip:<stage>`), so it syncs, scores and unlocks through code that already existed. No new table, no new endpoint.

## Why the old rule is still in there

My first version had only the "half the subjects" rule. While writing the tests I found a student it would have *re-locked*: one with Level 1 at 50% and Level 2 at 70% everywhere. The old average rule says 60%, open. The new share rule says nobody passed Level 1, locked.

So the old rule stays as a third way in, limited to the previous stage. Requirement 3 is pinned by a property-style test: it generates 400 random score maps and asserts that everything the old rule opened, the new rule also opens.

```kotlin
for (seed in 0 until 400) {
    val best = randomBestScores(seed)
    ladder.rungs.forEach { rung ->
        if (oldRungOpen(rung.category, best))
            assertTrue(Unlocks.rungOpen(rung.category, best, ladder))
    }
}
```

That one test let me change a rule that affects every user's home screen without worrying about breaking it.

## The small bug that would have made it pointless

The "best scores" query that drives unlocks only counted attempts in `level` and `retry_all` mode. A Skip test is mode `skip`. Without a one-word change to that `IN (...)` list, every Skip test would have scored, celebrated and then opened nothing. The test that caught it is three lines long. I write that kind of test first now.

## Two more traps

- **Daily Mix moved with the locks.** It used to draw new questions from the highest *open* stage. With three stages open on day one, a beginner would have got Deep Learning questions first. It now draws from the highest stage you have actually *tried*, falling back to Stage 0.
- **"Pass" meant two things.** The hint said "Pass Level 1" (60%), while the subject screen showed its ✅ at 70%. A code review spotted it. The hint now says "Score 60% on Level 1…", so the number on the screen is the one that matters.

## What I'd tell another builder

Locks are product copy disguised as logic. Write down what the lock is *for*, make it explain itself, give experts an exit, and protect existing users with a test that compares the old rule to the new one. The full reasoning lives in the app repo as a decision record. That's a habit worth stealing too.
