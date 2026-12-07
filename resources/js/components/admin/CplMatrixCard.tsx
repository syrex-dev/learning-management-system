import { SectionCard, StatusBadge } from '@/components/ui';

export interface CplMatrixProgram {
    program_id: number;
    program_code: string;
    program_name: string;
    kaprodi_name: string;
    total_los: number;
    covered_los: number;
    coverage_percent: number;
    los: Array<{
        id: number;
        code: string;
        description: string;
        mapped_count: number;
        is_covered: boolean;
        mapped_classes: Array<{
            class_id: number;
            class_code: string;
            course_code: string;
            course_name: string;
            rps_status: string;
            cpmk_codes: string[];
        }>;
    }>;
}

export function CplMatrixCard({ cplMatrix }: { cplMatrix: CplMatrixProgram[] }) {
    if (cplMatrix.length === 0) {
        return null;
    }

    return (
        <SectionCard
            title="Matriks Pemetaan CPL & CPMK Program Studi"
            subtitle="Tinjauan cakupan Capaian Pembelajaran Lulusan (CPL) terhadap RPS kelas aktif lintas kurikulum"
        >
            <div className="space-y-4">
                {cplMatrix.map((prog) => (
                    <div key={prog.program_id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <span className="font-mono font-semibold text-[var(--accent-fg)]">{prog.program_code}</span>{' '}
                                <span className="font-semibold text-[var(--text)]">{prog.program_name}</span>
                                <span className="ml-2 text-[11px] text-[var(--text-3)]">Kaprodi: {prog.kaprodi_name}</span>
                            </div>
                            <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-2)]">
                                Cakupan CPL: {prog.covered_los}/{prog.total_los} ({prog.coverage_percent}%)
                            </span>
                        </div>
                        {prog.los.length === 0 ? (
                            <p className="mt-2 text-[11px] text-[var(--text-3)]">Belum ada butir CPL terdaftar.</p>
                        ) : (
                            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                                {prog.los.map((lo) => (
                                    <div key={lo.id} className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-[11px] font-bold text-[var(--accent-fg)]">{lo.code}</span>
                                            <StatusBadge
                                                status={lo.is_covered ? 'disetujui' : 'draf'}
                                                labelOverride={lo.is_covered ? `${lo.mapped_count} Kelas` : 'Belum Dipetakan'}
                                            />
                                        </div>
                                        <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-2)]">{lo.description}</p>
                                        {lo.mapped_classes.length > 0 && (
                                            <div className="mt-1.5 flex flex-wrap gap-1">
                                                {lo.mapped_classes.map((mc) => (
                                                    <span
                                                        key={mc.class_id}
                                                        className="rounded bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]"
                                                    >
                                                        {mc.class_code} ({mc.cpmk_codes.join(', ')})
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </SectionCard>
    );
}
