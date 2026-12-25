# Goldfish Review Report: Stage 5 (Initial Zoom Out)

**Target:** `/home/user/ewi/docs/designs/pk-u6-tinjauan-per-karyawan.md` (lines 1–100)
**Standard:** zoom-out document standard
**Date:** 13 Dec 2026

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | **not run** |
| `egm-inventive-catalyst` | **not run** |

**Why they did not run:** this synthesizer session had no subagent (Agent) tool, so neither reviewer could be started, and a retry was not possible either. Under the synthesizer rules, a reviewer that did not run is never counted as a reviewer with zero findings. **This report does not replace the Stage 5 Goldfish review.** Run Stage 5 again in a session that can start subagents.

To leave the caller something to work with, the synthesizer read the target and the GoldfishContext files itself. The observations below come from that read, **not from the reviewer lenses**. The lens each one would most likely belong to is shown in brackets. Each one is grounded in a file:line reference. Treat them as input for the real review, not as its result.

## Severity breakdown (synthesizer direct read only)

- 🔴 Blocker: 0
- 🟡 Major: 4
- 🟢 Nit: 3

## Prioritized Findings (Blockers -> Major -> Nits)

### 🟡 The design separates employees but does not address the 120-employee problem it cites - Severity: Major
* **Reviewer Lens:** `[zoom-out]` (synthesizer read)
* **Affected Scope:** §1 line 13; §2 line 21; §4 lines 35–48
* **Discrepancy Description**: The doc uses "Kalau ada 120 karyawan gua bingung" as a core motivation (line 13). The solution, though, is a native `<select>` with one option per employee plus a sequential "Berikutnya" button (line 37). With 120 employees, HR gets a 120-option dropdown, no overall progress figure (for example "12 dari 120 selesai"), no filter by status, and 120 separate solution runs. In the UAT, the participants also worried about clicking person by person: "Ini kita ngeklik lagi satu-satu" (`transkrip-uat-11des.md:2984`) and "masing-masing orang itu kan" (`:2990`). The doc does not say how one-person-at-a-time execution stays workable at the scale it names.
* **Rationale & Recommendation**: Either state that scale is out of scope for this round (small teams only, matching §7.9) and remove 120 as the success criterion, or add the smallest overview that works at scale: a progress count and a status filter. The next finding gives one way to do this.

### 🟡 The gap detail table may be a better per-employee entry point than a new select [Inventive alternative] - Severity: Major
* **Reviewer Lens:** `[inventive-catalyst]` (synthesizer read)
* **Affected Scope:** §4 lines 35–48 and 61–62; `apps/web/src/screens/b5-tna/TnaGapView.vue:200-223`
* **Discrepancy Description**: The gap detail screen already renders a per-employee `UiDataTable` ("Karyawan dalam gap ini", `TnaGapView.vue:200-201`), and the spec adds a "Tinjau" link to each row (line 62). That table could also carry the three-state status (belum ditinjau / solusi belum jalan / selesai) and become the overview. It can already sort and scan many rows. The review screen would then only show one person. Today the spec builds a second employee list inside the review screen, with its own sorting and default-selection rules (lines 46–48).
* **Rationale & Recommendation**: Weigh "status column in the gap table + one-person review screen" against "select in the review screen". The first keeps the mockup's one-person review intact (line 17, `Main.dc.html:1934-1938`) and handles 120 rows better. It also removes the surprise described in the next finding. The cost is that status must be computable on the gap screen, which may require data the screen does not load today. Record the choice either way.

### 🟡 "Tinjau {nama}" can open a different person without saying so - Severity: Major
* **Reviewer Lens:** `[zoom-out]` (synthesizer read)
* **Affected Scope:** §4 line 62; §7 test 7 line 82
* **Discrepancy Description**: An employee row with no findings still gets a "Tinjau" link labelled "Tinjau {nama}". The review screen then quietly selects a different employee (the first one not finished), and this is marked `[⏳ DITERIMA]`. For HR, clicking "Tinjau Budi" and seeing Dimas is a trust and comprehension problem. It is worse at scale, where HR cannot easily tell that the switch happened.
* **Rationale & Recommendation**: Hide the link on rows that have no findings or solutions (if the gap screen has that data). Otherwise, when the requested `userId` is not in the list, show a short line on the review screen such as "{nama} belum punya temuan". Re-examine whether this should really be an accepted gap.

### 🟡 The spec does not record its sequencing against the 13 Dec pilot decision - Severity: Major
* **Reviewer Lens:** `[zoom-out]` (synthesizer read)
* **Affected Scope:** header line 3; §9 line 100
* **Discrepancy Description**: The UAT analysis decides that PK-U6 "tidak lagi memblokir" the internal pilot and is required only before the company-wide pilot of 120 employees (`analisa-uat-11des.md:353`; open question #2 at `:325`). The spec cites §7.9 (line 3) but never states this. §9 also plans to turn the flag on for tenant `elitery` "setelah digabung". That is the same tenant the internal pilot runs on (`analisa-uat-11des.md:337`), which is being restored to snapshot f and then flag-checked (`:369-370`). So the review UI could change in the middle of the pilot, and nothing in the spec says whether that is intended.
* **Rationale & Recommendation**: Add one line on priority and timing: either "not required for the internal pilot; enable after the pilot or at an agreed point", or "enable before the pilot data import". Also tie the §9 enablement to the snapshot-f restore and flag re-check steps, so the flag is not lost or turned on by accident.

### 🟢 The UAT quote is shortened in a way that changes its meaning - Severity: Nit
* **Reviewer Lens:** `[zoom-out]` (synthesizer read)
* **Affected Scope:** §1 line 12
* **Discrepancy Description**: The spec quotes "Solusinya juga harusnya enggak di satu-satu". The transcript says "Solusinya juga harusnya solusinya enggak di situ tuh enggak di satu-satu" (`transkrip-uat-11des.md:2954`, at 2:16:53, not inside the 2:15:42 exchange). The original is ambiguous: "not in one" fits the spec's reading, but the "satu-satu" remark at `:2984` reads more like a complaint about clicking one at a time.
* **Rationale & Recommendation**: Quote it in full with its timestamp, and acknowledge the ambiguity, because it bears on the bulk-versus-per-person question in the first finding.

### 🟢 The "N tindakan perbaikan dibuat" note may carry over from the previous employee - Severity: Nit
* **Reviewer Lens:** `[codebase-details]` (synthesizer read; outside the requested lenses, flagged for the later stages)
* **Affected Scope:** §4 line 51; `TinjauanView.vue:201-204, 217`
* **Discrepancy Description**: `handedNote` falls back to `handedCount.value`, a single ref set by the last `handoff()` (`:217`). If that ref is not reset or keyed by employee, a client-side switch to another employee (line 48: "tidak memuat ulang data") can show the previous person's count.
* **Rationale & Recommendation**: In §4 or §8, say that `handedCount` is reset or derived per employee, and add a check for it to §7 test 6.

### 🟢 The status date is after the review date - Severity: Nit
* **Reviewer Lens:** `[zoom-out]` (synthesizer read)
* **Affected Scope:** line 3
* **Discrepancy Description**: The header says "spek putaran 1 (14 Des 2026)", but the review is running on 13 Dec 2026, and the UI research the spec cites is dated 13 Dec (line 55).
* **Rationale & Recommendation**: Correct the date.

## Checked and consistent (no finding)

- **One person per review matches the mockup.** The mockup's review screen renders findings from a single interview (`Main.dc.html:1934-1938`) using the three cards at `:676-700`, so the claim on line 17 holds.
- **The API already returns the per-person fields.** `userId` and `userName` are in the B7 solutions contract (`b7-tinjauan-hr.md:89,93`), and the web spec shows the name was previously displayed on finding rows (`b7-tinjauan-web.md:45`). This supports "no new API" (§2, §5).
- **The code matches the stated root cause.** `runTraining()` and `handoff()` operate on all of `solutions.training` / `solutions.improvement` for the gap (`TinjauanView.vue:159-189, 205-219`), as line 15 says.
- **Status 1 uses the right test.** It relies on `current(f) === ''` (`TinjauanView.vue:62`), which is consistent with the 24 Nov preselect decision (`:63-68`).
- **The flag approach is valid.** It follows CLAUDE.md rule 3, and `tna.review_workspace` exists (`apps/api/src/core/flags/index.js:49`).

## Next step

Run Stage 5 again with `egm-zoom-out` and `egm-inventive-catalyst` in a session where subagents can be started, using the same GoldfishContext. Give the reviewers the observations above as extra input if useful, but do not treat them as the stage result.
