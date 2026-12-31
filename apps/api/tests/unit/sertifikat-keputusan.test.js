// Sertifikat butir 3: aturan persetujuan saran kompetensi sertifikat (spek docs/designs/sertifikat-kompetensi.md 8.3).
const { decide, evaluate, POLICIES, DecisionError } = require('../../src/modules/dna/certification-domain');

const fresh = { status: 'suggested', supervisorDecision: null, supervisorBy: null, hrDecision: null, hrBy: null };
const spv = { kind: 'supervisor', userId: 'spv-1' };
const hr = { kind: 'hr', userId: 'hr-1' };
const step = (claim, actor, decision, policy = 'supervisor_and_hr', currentSupervisorId = 'spv-1') => {
  const r = decide({ claim, actor, decision, policy, currentSupervisorId });
  return { ...claim, ...r.patch, status: r.status };
};
const code = (fn) => { try { fn(); return null; } catch (e) { return e instanceof DecisionError ? e.code : e.message; } };

describe('Persetujuan sertifikat: aturan', () => {
  it('hanya dua aturan yang tersedia', () => {
    expect(POLICIES).toEqual(['supervisor_and_hr', 'supervisor_or_hr']);
  });

  it('atasan dan HR: satu persetujuan belum cukup, dua persetujuan = disetujui (urutan bebas)', () => {
    const a = step(fresh, spv, 'approve');
    expect(a).toMatchObject({ status: 'suggested', supervisorDecision: 'approve', supervisorBy: 'spv-1' });
    expect(step(a, hr, 'approve')).toMatchObject({ status: 'approved', hrDecision: 'approve', hrBy: 'hr-1' });
    const b = step(fresh, hr, 'approve');
    expect(b.status).toBe('suggested');
    expect(step(b, spv, 'approve').status).toBe('approved');
  });

  it('atasan atau HR: satu persetujuan cukup', () => {
    expect(step(fresh, spv, 'approve', 'supervisor_or_hr').status).toBe('approved');
    expect(step(fresh, hr, 'approve', 'supervisor_or_hr').status).toBe('approved');
  });

  it('karyawan tanpa atasan langsung: persetujuan HR cukup walau aturannya atasan dan HR', () => {
    expect(step(fresh, hr, 'approve', 'supervisor_and_hr', null).status).toBe('approved');
  });

  it('persetujuan atasan lama tidak dihitung setelah atasan berganti', () => {
    const a = step(fresh, spv, 'approve');
    expect(step(a, hr, 'approve', 'supervisor_and_hr', 'spv-2').status).toBe('suggested');
    expect(step(a, hr, 'approve', 'supervisor_or_hr', 'spv-2').status).toBe('approved');
  });

  it('satu penolakan dari atasan atau HR langsung menolak, apa pun aturannya', () => {
    for (const policy of POLICIES) {
      expect(step(fresh, spv, 'reject', policy).status).toBe('rejected');
      expect(step(step(fresh, spv, 'approve', policy === 'supervisor_and_hr' ? policy : 'supervisor_and_hr'), hr, 'reject', policy).status).toBe('rejected');
    }
  });

  it('yang sudah disetujui bisa ditolak kemudian, tetapi tidak disetujui ulang', () => {
    const ok = step(step(fresh, spv, 'approve'), hr, 'approve');
    expect(step(ok, spv, 'reject')).toMatchObject({ status: 'rejected', supervisorDecision: 'reject' });
    expect(code(() => step(ok, hr, 'approve'))).toBe('ALREADY_APPROVED');
  });

  it('yang ditolak tidak bisa diputus lagi sampai HR membukanya', () => {
    const no = step(fresh, hr, 'reject');
    expect(code(() => step(no, spv, 'approve'))).toBe('ALREADY_REJECTED');
    expect(code(() => step(no, hr, 'reject'))).toBe('ALREADY_REJECTED');
  });

  it('peran yang sama boleh mengubah keputusannya selama belum final', () => {
    const a = step(fresh, spv, 'approve');
    expect(step(a, { kind: 'supervisor', userId: 'spv-1' }, 'approve').status).toBe('suggested');
    expect(step(a, { kind: 'supervisor', userId: 'spv-1' }, 'reject').status).toBe('rejected');
  });

  it('satu orang tidak boleh mengisi keputusan atasan dan HR sekaligus', () => {
    const a = step(fresh, { kind: 'supervisor', userId: 'x' }, 'approve', 'supervisor_and_hr', 'x');
    expect(code(() => step(a, { kind: 'hr', userId: 'x' }, 'approve', 'supervisor_and_hr', 'x'))).toBe('SAME_PERSON');
  });

  it('keputusan dan aturan yang tidak dikenal ditolak', () => {
    expect(code(() => step(fresh, hr, 'setuju'))).toBe('BAD_DECISION');
    expect(code(() => step(fresh, hr, 'approve', 'hr_only'))).toBe('BAD_POLICY');
  });

  it('evaluate: ganti aturan ke "atau" menyetujui saran yang sudah punya satu persetujuan sah', () => {
    const a = step(fresh, spv, 'approve');
    expect(evaluate(a, 'supervisor_or_hr', 'spv-1')).toBe('approved');
    expect(evaluate(a, 'supervisor_or_hr', 'spv-2')).toBe('suggested');
    expect(evaluate(fresh, 'supervisor_or_hr', 'spv-1')).toBe('suggested');
  });
});
