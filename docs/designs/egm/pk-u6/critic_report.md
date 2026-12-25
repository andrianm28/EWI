# Goldfish Review Report — Stage 7 (Critic Review)

**Target:** `/home/user/ewi/docs/designs/pk-u6-tinjauan-per-karyawan.md` (`lines 1–72`)
**Standard:** `feature-spec-standard` (egm-design, egm-structural)
**Date:** 13 Des 2026

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-design` | not run |
| `egm-structural` | not run |
| `egm-style` | not run |

**Important:** I could not start any reviewer subagent because the subagent (Agent) tool is not available in this session. All three reviewers are marked `not run`, and none of them counts as a reviewer with zero findings. To still give the Elephant something to work with, the synthesizer did one pass of its own through the three lenses (design: gaps, edge cases, multi-tenant, privacy, concurrency, a11y; structural: feature-spec-standard; style). I checked each finding against the GoldfishContext files listed below. Treat these findings as **one reviewer's opinion, not an independent swarm result**. Re-run Stage 7 with real reviewers before you treat this stage as closed.

Context read: `CLAUDE.md`, `b7-tinjauan-hr.md`, `paritas-mockup/b7-tinjauan-web.md`, `TinjauanView.vue`, `TnaGapView.vue`, `api/lna.ts`, `core/flags/index.js`, `analisa-uat-11des.md` (U-17), `Main.dc.html` 671–702 and 1910–1944, plus `screens/b5-tna/api.ts`, `api/src/modules/tna/gap-routes.js:146-177`, `e2e/support/tinjauan.ts`.

Severity breakdown: 🔴 2 · 🟡 7 · 🟢 8

---

## Prioritized Findings (Blockers -> Major -> Nits)

### 🔴 1. "Pindah karyawan tidak memuat ulang data" contradicts the existing `route.fullPath` watcher - Severity: Blocker
* **Reviewer Lens:** `egm-design` (synthesizer pass)
* **Affected Scope:** Lines 48, 50–53 (§4)
* **Discrepancy Description**: The spec stores the selected employee in query `userId` with `router.replace` and says switching does not reload. `TinjauanView.vue:53`, however, watches `route.fullPath` and on every change clears `errors`, resets `handedCount`, and calls `load()`. That calls `reviewQueue` plus `reviewSolutions` again for the whole gap, which means `catalog.match` per finding that has no plan (`b7-tinjauan-hr.md:97`). So every switch, every "Berikutnya" click, and even the automatic `replace` after the first load (line 48: when `userId` is missing or unknown) would reload the whole gap, which is the opposite of what the spec says. The spec does not mention changing the watcher.
* **Rationale & Recommendation**: State it explicitly: with the flag on, the watcher reacts only to the gap key (`kind`/`competencyId`/`metricType`/`name`/`period`), not to `userId`/`tab`. Also decide what happens to `errors` and `handedCount` when switching employee (see 🟡 5). Add an e2e test that switching employee makes no new `GET /tna/review*` request.

### 🔴 2. Switching employee while a solution is running sends another employee's findings - Severity: Blocker
* **Reviewer Lens:** `egm-design` (concurrency)
* **Affected Scope:** Lines 37, 48, 52–53 (§4)
* **Discrepancy Description**: In `runTraining()` the list `training.value` is read **after** `await confirmSuggestions('training')` (`TinjauanView.vue:162` then `:170`). In `handoff()`, `pendingHandoff.value` is read after `await confirmSuggestions('improvement')` (`TinjauanView.vue:211` then `:214`). Once these computeds are filtered to the selected employee (line 51), HR can switch person through the select or "Berikutnya" while the confirmation is still running. The plan/assign or `improvement-handoff` then runs for the **newly selected** person. A handoff cannot be undone (it creates an Improvement Needs action), so this repeats U-17 ("solusi untuk orang yang salah") in a new form. The spec does not lock the selector while `busy`/`solutionBlocked`, and it does not say to pin a `userId` snapshot.
* **Rationale & Recommendation**: Require either (a) taking a snapshot of `userId` and the finding list at the start of `runTraining`/`handoff`, and using it for the whole run including `confirmSuggestions`, or (b) `aria-disabled` on the select and "Berikutnya" while `solutionBlocked` (keep focus, as at `TinjauanView.vue:108`). Option (a) is safer. Add an e2e test: run "Buat tindakan…" for Sari, switch to Dimas before the response arrives, and check that the `findingIds` are Sari's only.

### 🟡 3. "Solusi belum jalan" status does not match the card's own completion condition - Severity: Major
* **Reviewer Lens:** `egm-design` (edge cases)
* **Affected Scope:** Lines 41–44
* **Discrepancy Description**: Status 2 only checks "temuan pelatihan tanpa rencana". For a tenant with `delivery.assignAvailable`, the card only counts as done when every plan has `assignmentStatus === 'sent'` (`allSent`, `TinjauanView.vue:156`). A plan with `assignmentStatus` `null`/`failed`/`sending` makes the status "Selesai" while the card still shows "Tugaskan di EliteMentor". "Berikutnya" then skips that person. The phrase "(hanya bila `inaEnabled`)" is also unclear: does it apply only to the improvement clause, or to the whole of status 2?
* **Rationale & Recommendation**: Define status 2 from the same predicates the card uses: not `allSent` (EM) / not `allPlanned` (LMS) for training, and `pendingHandoff.length > 0 && inaEnabled` for improvement. Write the `inaEnabled` condition only on the improvement clause. Add a test fixture with a plan whose `assignmentStatus: 'failed'`.

### 🟡 4. Findings marked "Perlu ditinjau HR" (`held`) make an employee "Selesai" - Severity: Major
* **Reviewer Lens:** `egm-design` (gaps)
* **Affected Scope:** Lines 42–44, 37
* **Discrepancy Description**: A `held` finding has `current(f) === 'needs_review'` (`TinjauanView.vue:62`), so it does not count under status 1. Status 2 only looks at training and improvement. An employee whose findings are all `held` therefore gets "Selesai", and "Berikutnya" never brings them back, even though "Perlu ditinjau HR" by definition still needs HR action. With 120 employees these findings slip through.
* **Rationale & Recommendation**: Add a status (for example "{n} ditahan"), or count `held` as not yet done for "Berikutnya". Or state explicitly as `[⏳ DITERIMA]` that held findings are reviewed only in the old queue, and give the reason.

### 🟡 5. `handedCount` and `errors` are page-level state, not per employee - Severity: Major
* **Reviewer Lens:** `egm-design` (gaps)
* **Affected Scope:** Line 51 ("catatan 'N tindakan perbaikan dibuat…'")
* **Discrepancy Description**: `handedCount` is a single `ref` (`TinjauanView.vue:28, 217`) and `handedNote` uses `handedCount ?? improvement.length` (`:203`). After a handoff for Sari, switching to Dimas (whose improvement findings were already handed off earlier) shows Sari's number. The spec only says "disaring". Error messages from the previous person's actions (`errors`, which name finding titles) also stay visible after switching once the reload is removed (🔴 1).
* **Rationale & Recommendation**: Specify: `handedCount` is per `userId` (map) or is reset on switch, and `errors` are cleared on switch (or kept on purpose, with a reason).

### 🟡 6. Performance: the risk lies in reloading after every action, not only in the first load - Severity: Major
* **Reviewer Lens:** `egm-design` (scalability)
* **Affected Scope:** Line 66 (§5)
* **Discrepancy Description**: §5 only marks the first-load time as `[⚠️ BELUM TERVERIFIKASI]`. A per-employee flow, however, multiplies classify clicks, and each `classify` calls `reviewSolutions` for the **whole gap** again (`TinjauanView.vue:128`; also `:93`, `:184`, `:219`), with `catalog.match` for each finding that has no plan (`b7-tinjauan-hr.md:97`). For 120 employees this cost repeats for every click. The spec also sets no threshold ("bila lambat" without a number) and no measurement step before pilot.
* **Rationale & Recommendation**: Name this risk and a threshold (for example p95 `reviewSolutions` < 2 s for the largest elitery gap), and say who measures it on seed/staging and when (before 15 Des?). Note the next mitigation path (filter `userId` on `/review/solutions` only for the post-action reload, while the full list stays from the first load).

### 🟡 7. "Berikutnya" and focus management are not specified for all cases - Severity: Major
* **Reviewer Lens:** `egm-design` (accessibility, edge cases)
* **Affected Scope:** Lines 37, 59
* **Discrepancy Description**: (a) "berikutnya, urutan daftar" does not say whether it wraps (current person is last, someone earlier is not done yet) or whether the current person is excluded. (b) "Berikutnya" can also disappear **because of an action** (the last person becomes "Selesai" after "Buat tindakan…"), not only through navigation. In that case focus sits on the action button, which is itself replaced by a `UiNote` (`TinjauanView.vue:267, 291`), so focus is lost to `body`. Line 59 only covers the case "Berikutnya yang hilang (orang terakhir)". (c) It is not said whether the live region announces anything on the first automatic selection or on load from `?userId=`. (d) The `<option>` text ("{nama} · {status}") changes after an action while the select is visible. It is not said whether status changes are announced.
* **Rationale & Recommendation**: Define: the next non-"Selesai" person **after** the current one, wrapping round, excluding the current one. When the action button or "Berikutnya" disappears after an action, focus goes to the success note (`tabindex=-1`) or to the select. "Menampilkan {nama}" is announced only on user-initiated switches. After an action, announce the new status ("Sari: Selesai").

### 🟡 8. A "Tinjau" link to an employee with no findings silently opens someone else - Severity: Major
* **Reviewer Lens:** `egm-design` (edge cases / UX safety)
* **Affected Scope:** Lines 48, 62
* **Discrepancy Description**: HR clicks "Tinjau Budi" and lands on Dimas with no explanation. The marker `[⏳ DITERIMA]` accepts this, but the spec does not weigh the risk: the feature exists precisely so that HR does not act on the wrong person (U-17). The `id` in the gap detail is a user id (`gap-routes.js:154, 167-169`), so it matches `ReviewItem.userId` (`lna.ts:35`). The match is correct; only the fallback is a problem.
* **Rationale & Recommendation**: Add one short line (for example `UiNote`: "Belum ada temuan AI untuk {nama}. Menampilkan {nama lain}."), or hide the "Tinjau" link for rows with no session/findings (the gap detail already has `session.status`). If it is still accepted, give the reason in the marker.

### 🟡 9. feature-spec-standard: no alternatives section and no Risks & Mitigations section - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** §1–§6 (lines 7–72)
* **Discrepancy Description**: The standard requires an evaluation of alternatives with concrete reasons. §5 only rejects "API baru". There is no comparison of UI alternatives, for example: (a) one list grouped by employee with headings plus solution buttons per group; (b) a master-detail list (employee table + panel) instead of a `<select>`, which matters for 120 people; (c) tabs; (d) per-employee review across gaps (only marked as out of scope). Risks (wrong person, stale data with two HRs, performance, duplicate names) are scattered or missing. There is no Risks & Mitigations section.
* **Rationale & Recommendation**: Add "Alternatif yang dipertimbangkan" (2–3 options, reason for rejecting each: mockup card shape, 120 people, a11y) and "Risiko dan mitigasi" (🔴 2, 🟡 4, 🟡 6, 🟡 8, 🟢 12).

### 🟢 10. Several HRs at once: statuses go stale because switching does not reload - Severity: Nit
* **Reviewer Lens:** `egm-design` (concurrency)
* **Affected Scope:** Lines 41, 48
* **Discrepancy Description**: With 120 employees, two HRs will likely split the work. Statuses come only from the first load, so "Berikutnya" can send HR to someone already finished by another HR. Writes stay safe (409 → `refresh`, `TinjauanView.vue:133-135`; handoff `already`), but the spec does not mention it.
* **Rationale & Recommendation**: Record it as `[⏳ DITERIMA]` along with the existing 409 protection.

### 🟢 11. Duplicate names and "Tanpa nama" cannot be told apart in the select - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** Line 46
* **Discrepancy Description**: Two "Dimas" employees or several "Tanpa nama" produce identical options. Sorting by `userId` does not help a human. `ReviewItem` has no job title.
* **Rationale & Recommendation**: Add a suffix for duplicate names (for example "Dimas (2)"), or accept it explicitly.

### 🟢 12. HR who is also an employee in the gap - Severity: Nit
* **Reviewer Lens:** `egm-design` (privacy / conflict of interest)
* **Affected Scope:** Lines 46, 62, 68
* **Discrepancy Description**: The gap detail marks `self` ("(Anda)", `TnaGapView.vue:202`). The spec does not say whether HR's own findings appear in the selector, or whether "Tinjau" is shown for their own row.
* **Rationale & Recommendation**: State the behaviour (follow the B7 API; for example mark "(Anda)" or exclude).

### 🟢 13. Privacy and multi-tenant: confirmed adequate, with one small note - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** Lines 24, 31, 68
* **Discrepancy Description**: Claims checked: `userId`/`userName` exist per finding and per solution (`lna.ts:35, 53, 57`). The screen is HR only (`b7-tinjauan-web.md:53`). The flag is per tenant and can be turned off with the kill switch (`flags/index.js:86-98`). No new tenant query. Remaining note: `userId` in the URL ends up in browser history and access logs, which is new compared with today's URL (gap only).
* **Rationale & Recommendation**: Add one sentence that `userId` is an opaque UUID, is used only to filter on the client, and the server ignores it, so there is no IDOR path.

### 🟢 14. Spec date is later than the research and today's date - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Line 3
* **Discrepancy Description**: "spek putaran 1 (14 Des 2026)" while the UI research is dated 13 Des (line 55) and this review runs on 13 Des.
* **Rationale & Recommendation**: Correct the date.

### 🟢 15. Line 17 sentence is incomplete - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Line 17
* **Discrepancy Description**: "Jadi tampilan per karyawan justru tiga kartu mockup untuk satu orang, tanpa mengubah kartunya" has no predicate. The claim itself is correct (the mockup draws one interview, `owner: 'Karyawan A'`, `Main.dc.html:1934-1943`).
* **Rationale & Recommendation**: For example: "Jadi tampilan per karyawan sama dengan mockup: tiga kartu untuk satu orang, bentuk kartu tidak berubah."

### 🟢 16. "Selesai" collides with the "Selesai" label in the gap detail - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Lines 44, 62
* **Discrepancy Description**: The Wawancara column in the gap detail already uses "Selesai" for the interview (`TnaGapView.vue:152`). The "Tinjau" link sits next to it. "Selesai" in the selector means the review is done, so the same word has two meanings across two screens.
* **Rationale & Recommendation**: Consider "Tuntas" or "Sudah ditinjau", or state that the difference is accepted.

### 🟢 17. Small wording and ordering points - Severity: Nit
* **Reviewer Lens:** `egm-style` / `egm-structural`
* **Affected Scope:** Lines 46, 48, 57–62
* **Discrepancy Description**: (a) Line 46 "(bukan ditolak)" is redundant because `items` already drops rejected findings (`TinjauanView.vue:38`). Fine as a reminder, but say it is a repeat. (b) Line 48 "selain itu karyawan pertama" is unclear; write "bila semua Selesai, karyawan pertama". (c) The subheading "Masuk dari detail gap" comes after "Aksesibilitas". The entry flow is easier to read before a11y, or as its own section.
* **Rationale & Recommendation**: Small wording fixes.

---

## Note on scope outside the FeatureRange (lines 73–101, not reviewed)
The test list in §7 does not cover 🔴 1 (no reload on switch), 🔴 2 (switching during `busy`), 🟡 3 (`assignmentStatus` failed) or 🟡 4 (`held`). Add them when the spec is revised.
