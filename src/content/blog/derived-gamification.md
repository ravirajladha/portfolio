---
title: XP, ranks and badges without a single new table
date: 2026-12-08
tag: Backend
minutes: 6
summary: The usual way to add gamification is counters in the database. I computed all of it from answers I already had. Here is why, the formulas, and the one honest trade-off.
---

This week [Epoch](/epoch), my AI/ML revision app, got XP, ranks, a daily goal, badges and a profile screen. The obvious design is a `user_xp` column, a `badges` table, and `xp += 12` on every correct answer.

I didn't build any of that. All of it is computed on the phone, every time, from data it already has.

## Why counters are a trap here

Epoch is offline-first. Answers are written to a local database and synced later, a student can use two phones, and sync retries happen. A stored counter in that world needs:

- **Idempotent increments.** Did this batch already add its XP, or is this a retry?
- **Conflict rules.** Phone A says 840 XP and phone B says 910. Which one wins?
- **A backfill.** Everyone who answered questions before the release starts at 0 unless you migrate them.
- **A migration whenever the formula changes.**

The app had already made this call once: *unlocks are never stored, they are derived from best scores*. Gamification is the same kind of data. It's a view over history, not a fact of its own.

## The formulas

All of this lives in one pure Kotlin object with no database access, which makes it easy to test.

- **XP per answer:** `10 × level` for a correct answer, `+2` if no hint was used, and `0` if wrong. Climbing to harder levels pays more, and trying before peeking pays a little.
- **Rank r** starts at `50 × (r-1) × r` XP: 0, 100, 300, 600, 1,000… Each rank needs 100 XP more than the last, so the first ranks come in the first session and later ones take weeks. I call it *Rank*, not *Level*, because "Level" already means question difficulty in this app. Two meanings of one word on the same screen is how you confuse people.
- **Daily goal:** 20 answers per *local* day (two quizzes), drawn as a ring.
- **Badges:** eight rules over the same data. Examples: first quiz, a perfect score on a quiz of five or more, 3/7/30-day streaks, opening Stage 3, 70% on an Expert level, 100 correct answers. Each badge carries a "how to earn it" line, so locked badges show the way forward instead of just looking grey.

```kotlin
fun xpOf(a: AnswerFact) =
    if (!a.correct) 0 else 10 * a.level.coerceIn(1, 4) + if (a.hintUsed) 0 else 2

fun xpAtRank(r: Int) = 50 * (r - 1) * r
```

## "+48 XP" without saving anything

The result screen shows what the quiz earned: XP gained, a rank-up banner, new badges. That needs a *before* and an *after*. The usual move is to snapshot the state when the quiz starts and save it somewhere, which breaks if the app is killed mid-quiz.

Instead, `gameState` takes one optional parameter, `excludingAttempt`. The "before" state is simply the same computation with this attempt's answers left out:

```kotlin
val before = progress.gameState(open3, excludingAttempt = attemptId)
val after  = progress.gameState(open3)
val reward = Gamify.diff(before, after)   // xpGained, rankUp?, newBadges
```

Nothing is stored. It works after a crash, and it works when you reopen an old result tomorrow.

## Testing it

Because the core is a pure function of lists, the tests read like a spec:

- a fresh install has 0 XP, Rank 1, an empty 14-day chart and no badges
- every badge appears exactly at its threshold and not one step before
- answers are bucketed by the *device's* local date, so 11:30 pm in Bengaluru counts for today

The repository layer has one integration test on an in-memory SQLite database to check that the query joins answers to question levels and filters by account.

## The honest trade-off

XP is **per phone** for now. A phone knows the answers given on it, plus attempts claimed at login, but not answers given on your other phone. Two phones can show different XP.

I wrote that limit into the decision record instead of hiding it. The fix is additive: the server already has every answer, so it can return its own total on sync and the phone shows the larger one. Nothing on the phone has to change.

## When to derive and when to store

Derive when the value is a pure function of history you already keep, when several devices write that history, and when you expect to tune the formula. Store when computing it is too expensive, or when the history isn't yours to keep. For a revision app with a few thousand answers per user, recomputing takes milliseconds and saves a whole category of bugs.
