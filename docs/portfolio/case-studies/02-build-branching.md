# Case Study 2 · Build Branching

Overwriting a PC quote loses the previous assumptions: price observation, part revision, dataset version and evaluation.
Simbly stores each accepted edit as immutable revision content. A branch has a fixed base revision and a movable head;
branching from an earlier revision preserves the original and gives an experiment its own history.

`BuildService` resolves authoritative catalog values and copies part/price snapshots, version context, evaluation and
workspace metadata in a PostgreSQL transaction. Revisions/components/workspaces have immutability protections and same-build
foreign keys; restoring creates a new revision rather than editing an old record. The API checks server-derived ownership
before private branch/read/write/restore/diff actions. A shared link pins one selected revision, not a live branch.

Concurrent saves submit expectedHead. Row locking and head comparison admit one writer, return 409 to stale writers and
leave their browser draft intact. Idempotency keys avoid duplicate initial create on retries. Client draft shelves use
IndexedDB and synchronous backup; they are not an automatic server merge or cross-device synchronization system.

Diff compares stored installations, integer prices and relevant context. User-entered amounts/owned flags remain user
assertions. New catalog/benchmark/geometry versions do not mutate historical snapshots; current geometry re-evaluation
is a separate read-only report. No arbitrary history archive import or automatic merge is claimed.

Evidence: API integration tests inject concurrency/transaction failures and compare unchanged originals; Chromium covers
branch switches, draft recovery, restore and real-data comparison. Secure browser scenarios cover explicit guest migration,
cross-account denial and immutable originals after share duplication/revocation. This is local verification, not deployed
multi-instance acceptance. [Revision flow](../../architecture/IMPLEMENTED_ARCHITECTURE.md) matches actual JDBC/Flyway code.
