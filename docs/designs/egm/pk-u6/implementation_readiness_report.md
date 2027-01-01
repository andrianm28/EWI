# Goldfish Review Report: Stage 9, Implementation Readiness Test

**Target:** `docs/designs/pk-u6-tinjauan-per-karyawan.md` (`73-100`; lines 1-72 read for context)
**Standard:** `resources/document_standards/implementation-readiness-standard.md` (applied to the implementation-readiness and codebase-details lenses)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-implementation-readiness` | not run as subagent (lens applied by synthesizer) |
| `egm-codebase-details` | not run as subagent (lens applied by synthesizer) |
| `egm-style` | not run as subagent (lens applied by synthesizer) |

This session had no subagent-spawning tool, so no Goldfish instances ran. The synthesizer read the persona, the standard, the target and every GoldfishContext file, then applied each lens directly and checked every finding against the repo. Because no independent A/B instances ran, recall is lower than a full swarm run. If the Elephant needs independent confirmation, it should rerun this stage with real reviewers.

**Severity breakdown:** 🔴 2 Blocker · 🟡 6 Major · 🟢 8 Nit

---

## Prioritized Findings (Blockers -> Major -> Nits)

### 🔴 1. Switching employees through `router.replace` reloads data because of the existing `fullPath` watcher, which contradicts "tidak memuat ulang data". Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** Lines 82, 88-93 (§7 test 7, §8 TinjauanView), and normative §4 line 48
* **Discrepancy Description:** The spec stores the selected employee in query `userId` through `router.replace` and says switching is a local filter with no reload. In `apps/web/src/screens/b7-tinjauan/TinjauanView.vue:53`, `watch(() => route.fullPath, () => { errors.value = []; handedCount.value = null; load() })` runs on any query change. Every switch, every "Berikutnya" click, and the automatic default selection that writes `userId` (test 2, line 77: "URL memuat `userId`") would therefore refetch both endpoints, clear errors, reset `handedCount`, and bump `loadSeq`. Neither §8 nor the test list says to narrow this watcher, and no test would catch the regression (tests 3/6/7 still pass after a reload).
* **Rationale & Recommendation:** Add to §8 (TinjauanView): "Ganti `watch(route.fullPath)` dengan watch atas kunci gap saja (`JSON.stringify(gapRef)`); perubahan `userId` tidak memanggil `load()`." Say whether the default selection writes `userId` with `router.replace` (test 2 implies yes). Add an assertion to test 3: after selecting Sari, the number of `GET /tna/review` entries in `terkirim` stays at 1.

### 🔴 2. "Berikutnya" semantics are underspecified: wrap-around, whether the current employee counts, and how test 6 reaches "semuanya selesai". Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Line 81 (test 6); depends on §4 lines 37 and 59
* **Discrepancy Description:** §4 says "pindah ke karyawan berikutnya, urutan daftar, yang statusnya bukan 'Selesai'; tidak tampil bila tidak ada". It does not say (a) whether the search wraps to the top of the list, or (b) whether the currently selected employee counts as a candidate. These choices decide when the button disappears. With the fixture (Dimas and Sari both not done), choosing no-wrap means the button already disappears on Sari while Dimas is unfinished. Choosing wrap plus exclude-current means it stays until everyone else is done. Test 6 ("setelah semuanya selesai tombol hilang dan fokus ke select") gives no click sequence to get every employee to "Selesai", and the button can also disappear without being clicked (when HR finishes the last person's solution, focus is on the solution button). The focus rule on line 59 covers only the case where the click itself removes the button.
* **Rationale & Recommendation:** Pin the rule, for example: "kandidat = karyawan setelah yang terpilih, berputar ke awal, tidak termasuk yang terpilih, status ≠ Selesai; tombol tampil bila kandidat ada". Spell out test 6 step by step, for example: Berikutnya (Dimas→Sari) → Tugaskan + Buat tindakan for Sari → Berikutnya (→Dimas) → Tugaskan for Dimas → the button is gone. Also state which case moves focus to the select: only when the button disappears as the result of clicking it.

### 🟡 3. Switching employees while a solution is running can send the wrong employee's findings. Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 79-80, 93 (tests 4-5, TinjauanView change)
* **Discrepancy Description:** `handoff()` reads `pendingHandoff.value` at `TinjauanView.vue:214`, after `await confirmSuggestions('improvement')` at `:211`. `confirmSuggestions` also re-reads `unconfirmed(key)` at `:80`. Once these computeds are filtered per employee, changing the select during the await makes the next steps use the newly selected employee's findings. The spec does not disable the select or "Berikutnya" while `solutionBlocked` (`:117`) is true, and it does not require the selected `userId` to be captured when the click happens.
* **Rationale & Recommendation:** Pick one approach in §8 and require it: (a) the select and "Berikutnya" get `aria-disabled` while `solutionBlocked`, following the classification-button pattern at `:108-109` (which keeps focus), or (b) `runTraining`/`handoff`/`confirmSuggestions` take a `userId` captured at click time. Add an e2e case with a delayed `classify` or `handoff`: switching employees during the request does not change the `findingIds` that get sent.

### 🟡 4. "Selesai" status disagrees with the card when a plan exists but has not been sent. Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Line 77 (test 2 status strings); normative §4 line 43
* **Discrepancy Description:** Status 2 checks only "temuan pelatihan tanpa rencana". When `delivery.assignAvailable` is true, the card treats training as finished only when `allSent` holds (`TinjauanView.vue:156`, every `planItem.assignmentStatus === 'sent'`). A plan that failed to assign (409 `NEEDS_MODULE` or `ASSIGN_IN_PROGRESS`, see `b7-tinjauan.spec.ts:315-328`) would show the employee as "Selesai" in the selector while the card still offers "Tugaskan di EliteMentor", and "Berikutnya" would skip that employee. It is also unclear whether "(hanya bila `inaEnabled`)" applies only to the improvement clause.
* **Rationale & Recommendation:** Define status 2 using the card's own predicates: training is pending when `assignAvailable ? !allSent : !allPlanned` (computed per employee), and improvement is pending when `inaEnabled && pendingHandoff.length > 0`. Add a test: after an assign 409, the employee's status stays "Solusi belum jalan".

### 🟡 5. Test 5 does not catch a missing filter. Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Line 80 (test 5), line 75 (fixture)
* **Discrepancy Description:** In fixture `apps/web/e2e/support/tinjauan.ts:63-65`, Sari has the gap's only improvement finding, and Dimas's draft has an AI suggestion of `training` (confidence 0.9). Unfiltered code already sends `findingIds: [T_PERBAIKAN]`, as the existing assertion at `b7-tinjauan.spec.ts:371` shows. Test 5 therefore passes without the per-employee filter.
* **Rationale & Recommendation:** Use `temuan:` override with a decided `non_training` finding (or an `improvement`-suggested draft) for Dimas. Then assert that handoff for Sari sends only `[T_PERBAIKAN]` and that no `classify` for Dimas is sent.

### 🟡 6. `handedCount` and `errors` leak across employees. Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Line 93 (TinjauanView change); normative §4 line 51 ("catatan N tindakan perbaikan dibuat…")
* **Discrepancy Description:** `handedCount` is one gap-wide ref (`TinjauanView.vue:28`) and is used by `handedNote` (`:201-204`). If HR hands off for Sari and then switches to an employee whose improvements were all handed off earlier, the note shows Sari's count. Once finding 🔴1 is fixed, nothing resets it on a switch. `errors` from one employee's run likewise stay visible after switching to another employee.
* **Rationale & Recommendation:** State in §8 that switching employees resets `handedCount` (or stores it per `userId`) and clears `errors`. Extend test 3 or test 5: hand off for Sari, switch away and back, and check the note count.

### 🟡 7. The `per-karyawan.ts` contract is not specified. Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Line 92
* **Discrepancy Description:** "fungsi murni daftar karyawan + status + pilihan bawaan" gives no names, signatures, or inputs. The status logic depends on `current()`/`decided()` and `planned`, which live in the view (`TinjauanView.vue:60-62`, `:100`), on `delivery`/`inaEnabled` (see 🟡4), and on the "Berikutnya" rule (see 🔴2). The implementer has to decide what moves out of the view and what is injected. `apps/web/src` has no unit-test runner (no `*.test.ts`), so these functions are covered only through e2e. The spec should say so explicitly instead of leaving it implied by "fungsi murni".
* **Rationale & Recommendation:** List the exports with signatures, for example `employeesOf(items, solutions): {userId,name}[]`, `statusOf(userId, items, solutions, {assignAvailable, inaEnabled}): {kind, n?}`, `defaultUserId(list, statuses, queryUserId)`, `nextUserId(list, statuses, current)`. Either move `current()`/`decided()` into this module or pass them in.

### 🟡 8. No phases or checkpoints. Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Lines 88-97 (§8)
* **Discrepancy Description:** The standard requires incremental phases that each leave the build green. §8 is a flat checklist. The work does have a natural order, and stopping at certain points leaves the gates red. Example: turning the flag on in `demo.ts` changes `demo-alur.spec.ts` (finding 🟢9) before the view is finished.
* **Rationale & Recommendation:** Split the work into phases, for example: F1 flag (`flags/index.js`, `demo-flags.js`, `demo.ts`, all together for `seed-demo-flags.test.js`) plus red e2e tests 1-8; F2 `per-karyawan.ts` plus TinjauanView/b7.css (tests 1-8 green, `demo-alur` green); F3 the "Tinjau" link in TnaGapView (test 9); F4 CONTEXT.md. Gate after each phase: `npm run lint && npm test && npm run build && npm run e2e`.

### 🟢 9. `demo-alur.spec.ts` now runs with the flag on but is not mentioned. Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 73-86, 91
* **Discrepancy Description:** `FLAG_DEMO` (`apps/web/e2e/support/demo.ts:10-18`) feeds `SESI_DEMO`. `demo-alur.spec.ts:90-96` clicks "Tugaskan di EliteMentor" on the review screen and expects the success note. With the flag on, only the auto-selected Dimas is processed. The note still appears because Dimas's `allSent` becomes true, so the test probably passes, but the spec's claim that existing tests stay unchanged (§3) covers only the flag-off case.
* **Rationale & Recommendation:** Add `demo-alur.spec.ts` to §7 as a regression check that must pass unchanged with the flag on.

### 🟢 10. The "Tinjau" link: element, query and null-name handling. Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 84, 95
* **Discrepancy Description:** The aksi column (`TnaGapView.vue:205-207`) currently renders only "Batalkan". The spec does not say whether the link is a `UiButton variant="text" :to` or a `RouterLink`, whether `tab` is included (the existing `reviewTo` at `:30-32` includes it), or what the label is when `row.name` is null. It is confirmed that `DetailEmployee.id` equals the finding's `userId` (`apps/api/src/modules/tna/gap-routes.js:154`, `self: m.id === req.user.id`), but the spec should state that mapping. In tests, `getByRole('link', { name: 'Tinjau' })` without `exact` also matches "Langsung ke tinjauan HR" and every "Tinjau {nama}".
* **Rationale & Recommendation:** Specify: `UiButton variant="text" size="sm" :to="{ name:'review', query:{ ...gapRef, tab: backTab, userId: row.id } }"`, with `aria-label` "Tinjau {nama ?? 'Tanpa nama'}". In test 9, use exact accessible names. Also cover HR with only one of the two flags on, which should show no link.

### 🟢 11. The live-region announcement on initial load is unspecified. Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Line 78 (test 3)
* **Discrepancy Description:** The spec does not say whether "Menampilkan {nama}" is announced on the automatic default selection or only after user-initiated switches. It also gives no hidden-text technique (an existing visually-hidden utility class or `UiStatus`).
* **Rationale & Recommendation:** State "hanya setelah pindah oleh HR (select/Berikutnya), tidak saat muat awal". Name the class or component to use.

### 🟢 12. Test 8 and the 0-employee case have no fixture details. Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Lines 83, §4 line 39
* **Discrepancy Description:** Test 8 needs a `temuan:` override (for example `[TEMUAN_MOCKUP[0]]`), and the spec does not say so. The 0-employee case (no row shown, empty card text) has no test, and the existing `b7-tinjauan.spec.ts:384-390` runs with the flag off.
* **Rationale & Recommendation:** Name the fixture override for test 8 and add a flag-on case with `temuan: []`.

### 🟢 13. Sort and name expressions. Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** §4 line 46 (referenced by test 2)
* **Discrepancy Description:** `localeCompare('id')` is not a valid call shape for a two-name comparison, and the spec does not say whether "Tanpa nama" is the sort key for a null name.
* **Rationale & Recommendation:** Write `(a.name ?? 'Tanpa nama').localeCompare(b.name ?? 'Tanpa nama', 'id') || a.userId.localeCompare(b.userId)`.

### 🟢 14. The claim about the existing unit test understates what it checks. Severity: Nit (CALIBRATE)
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Line 86
* **Discrepancy Description:** `seed-demo-flags.test.js` does more than check that demo flags are known (`:20-23`). It also requires `DEMO_FLAGS` to equal the `true` keys of `SEMUA_MODUL` plus `FLAG_DEMO` (`:25-29`). This is why lines 91/§3 must change `demo-flags.js` and `demo.ts` together.
* **Rationale & Recommendation:** CALIBRATE to: "…memastikan flag demo dikenal dan sama dengan `FLAG_DEMO` e2e; kedua berkas diubah bersama."

### 🟢 15. The CONTEXT.md item is conditional although the glossary exists. Severity: Nit (CALIBRATE)
* **Reviewer Lens:** `egm-style`, `egm-codebase-details`
* **Affected Scope:** Line 97
* **Discrepancy Description:** "bila ada glosarium tinjauan" leaves a decision open. `CONTEXT.md:7` has a `### Training Needs (TNA)` section that already defines review terms (`:30`, `:58`).
* **Rationale & Recommendation:** Make it unconditional: add the term "Tinjauan per karyawan" under `### Training Needs (TNA)` and give the one-sentence definition in the spec.

### 🟢 16. Untraceable references in §9. Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Line 100
* **Discrepancy Description:** "aturan 11 Des" and "Panduan UAT langkah 5-1..5-4" have no file path, so the implementer cannot find the guide to update and cannot tell whether it is in this PR.
* **Rationale & Recommendation:** Give both paths, and say whether updating the guide is part of this PR (if it is, add it to §8) or belongs to the infra thread.

---

## Verified with no finding
- `FLAGS` in `apps/api/src/core/flags/index.js:4-75` has no `TNA_REVIEW_PER_EMPLOYEE` yet. The planned addition fits the pattern, and `KNOWN` picks it up automatically.
- `UiField` is exported from `@/ui` and already used with a native `<select>` (`TnaGapView.vue:227-234`). `b7.css` already exists and is imported (`TinjauanView.vue:13`).
- The fixture statuses in test 2 match the data. Dimas has 1 unheld draft, so "1 belum ditinjau". Sari has 2 decided findings, one training without a plan and one improvement not handed off, so "Solusi belum jalan". Sorting by name selects Dimas.
- The existing `b7-tinjauan.spec.ts` sets its own `FLAGS` (`:11`) without the new flag, so the "flag mati, test lama tanpa diubah" claim holds for that file.
