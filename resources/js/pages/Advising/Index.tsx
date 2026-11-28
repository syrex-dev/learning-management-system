import React, { useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Plus, Printer, Search, Users } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, Select, StatusBadge, cn, formatDateTimeId } from '@/components/ui';

interface CourseGradeItem {
    id: number;
    class_id: number;
    class_code: string;
    course_name: string;
    sks: number;
    presensi_score: number;
    final_score: number;
    letter_grade: string;
    is_published: boolean;
}

interface Props {
    advisees: Array<{
        id: number;
        identifier: string;
        name: string;
        prodi: string;
        semester: number;
        avg_score: number;
        avg_attendance: number;
        course_grades?: CourseGradeItem[];
        notes: Array<{
            id: number;
            topic: string;
            note: string;
            risk_level: string;
            created_at: string;
            advisor: { name: string };
        }>;
    }>;
}

export default function AdvisingIndex({ advisees }: Props) {
    const [selectedId, setSelectedId] = useState<number>(advisees[0]?.id ?? 0);
    const [searchQuery, setSearchQuery] = useState('');
    const [riskFilter, setRiskFilter] = useState<'all' | 'watch'>('all');

    const filteredAdvisees = advisees.filter((m) => {
        const latestRisk = m.notes[0]?.risk_level ?? (m.avg_attendance < 75 ? 'pantau' : 'normal');
        if (riskFilter === 'watch' && latestRisk === 'normal') return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return m.name.toLowerCase().includes(q) || m.identifier.toLowerCase().includes(q);
    });

    const active = filteredAdvisees.find((a) => a.id === selectedId) ?? filteredAdvisees[0] ?? advisees[0];

    const [topic, setTopic] = useState('');
    const [note, setNote] = useState('');
    const [risk, setRisk] = useState<'normal' | 'pantau' | 'prioritas'>('normal');

    const handleSaveNote = (e: React.FormEvent) => {
        e.preventDefault();
        if (!active) return;
        router.post(
            `/advising/${active.id}/notes`,
            { topic, note, risk_level: risk },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setTopic('');
                    setNote('');
                },
            },
        );
    };

    return (
        <AppShell>
            <Head title="Perwalian Dosen PA" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Bimbingan PA' },
                    ]}
                    eyebrow="Pendampingan Akademik"
                    title="Pemantauan Mahasiswa Bimbingan"
                    description="Pantau ketercapaian kehadiran serta nilai perkuliahan mahasiswa bimbingan dan dokumentasikan catatan perwalian."
                    actions={
                        active ? (
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="no-print inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                <Printer className="h-3.5 w-3.5" />
                                Cetak Lembar Perwalian
                            </button>
                        ) : null
                    }
                />

                {active && (
                    <div className="hidden border-b-2 border-slate-900 pb-3 print:block">
                        <div className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                            Politeknik Mardira Indonesia · Lembar Kendali Perwalian Akademik
                        </div>
                        <h2 className="mt-1 text-base font-bold text-slate-900">
                            {active.name} ({active.identifier})
                        </h2>
                        <div className="mt-0.5 text-xs text-slate-700">
                            {active.prodi} · Semester {active.semester} · Rata-rata Skor: {active.avg_score} · Kehadiran: {active.avg_attendance}%
                        </div>
                    </div>
                )}

                {advisees.length === 0 ? (
                    <SectionCard title="Daftar Mahasiswa Bimbingan">
                        <div className="flex items-center gap-2 text-xs text-[var(--text-3)]">
                            <Users className="h-4 w-4" />
                            Belum ada mahasiswa bimbingan yang ditugaskan.
                        </div>
                    </SectionCard>
                ) : (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                        {/* Mobile Quick Dropdown Selector */}
                        <div className="min-w-0 lg:hidden">
                            <SectionCard title={`Pilih Mahasiswa (${advisees.length})`}>
                                <Select
                                    value={active?.id ?? ''}
                                    onChange={(e) => setSelectedId(Number(e.target.value))}
                                    className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)]"
                                >
                                    {advisees.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.name} ({m.identifier}) — Hadir {m.avg_attendance}% · Skor {m.avg_score}
                                        </option>
                                    ))}
                                </Select>
                            </SectionCard>
                        </div>

                        <div className="hidden min-w-0 space-y-3 lg:sticky lg:top-20 lg:col-span-5 lg:block lg:self-start">
                        <SectionCard title={`Daftar Mahasiswa Bimbingan (${filteredAdvisees.length}/${advisees.length})`}>
                            <div className="mb-3 space-y-2">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Cari NIM atau nama..."
                                        className="h-8.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                                    <button
                                        type="button"
                                        onClick={() => setRiskFilter('all')}
                                        className={cn(
                                            'h-7 rounded text-[11px] font-medium transition-colors',
                                            riskFilter === 'all' ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs' : 'text-[var(--text-2)]',
                                        )}
                                    >
                                        Semua ({advisees.length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setRiskFilter('watch')}
                                        className={cn(
                                            'h-7 rounded text-[11px] font-medium transition-colors',
                                            riskFilter === 'watch' ? 'bg-[var(--surface)] text-[var(--warning)] shadow-2xs' : 'text-[var(--text-2)]',
                                        )}
                                    >
                                        Pantau / Prioritas
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                {filteredAdvisees.map((m) => {
                                    const latestRisk = m.notes[0]?.risk_level ?? (m.avg_attendance < 75 ? 'pantau' : 'normal');
                                    return (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => setSelectedId(m.id)}
                                            className={`interactive-row flex w-full items-center justify-between rounded-lg border p-3 text-left ${
                                                active?.id === m.id
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                                                    : 'border-[var(--border)] bg-[var(--bg)]'
                                            }`}
                                        >
                                            <div>
                                                <div className="text-xs font-semibold text-[var(--text)]">{m.name}</div>
                                                <div className="font-mono text-[11px] text-[var(--text-3)]">
                                                    {m.identifier} · Sem {m.semester}
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <StatusBadge status={latestRisk} />
                                                <div className="mt-1 font-mono text-[11px] text-[var(--text-2)] tabular-nums">
                                                    Skor {m.avg_score} · Hadir {m.avg_attendance}%
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </SectionCard>
                    </div>

                    <div className="min-w-0 space-y-5 lg:col-span-7">
                        {active && (active.course_grades ?? []).length > 0 && (
                            <SectionCard
                                title={`Rincian Nilai & Kehadiran — ${active.name}`}
                                subtitle={`Rata-rata Skor: ${active.avg_score} · Rata-rata Hadir: ${active.avg_attendance}%`}
                            >
                                <div className="grid gap-2.5 sm:grid-cols-2">
                                    {(active.course_grades ?? []).map((cg) => (
                                        <div key={cg.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                                                    {cg.class_code} · {cg.sks} SKS
                                                </span>
                                                <span className="font-mono font-bold text-[var(--text)]">
                                                    {cg.final_score} ({cg.letter_grade})
                                                </span>
                                            </div>
                                            <div className="mt-1 truncate font-medium text-[var(--text)]">{cg.course_name}</div>
                                            <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-3)]">
                                                <span>Kehadiran: {Math.round(cg.presensi_score)}%</span>
                                                <span>{cg.is_published ? 'Nilai Terbit' : 'Sementara'}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        )}
                        {active ? (
                            <SectionCard
                                title={`Catatan Perwalian — ${active.name}`}
                                subtitle={`${active.identifier} · ${active.prodi}`}
                            >
                                <form onSubmit={handleSaveNote} className="mb-5 space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-4">
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <input
                                            type="text"
                                            required
                                            placeholder="Topik perwalian..."
                                            value={topic}
                                            onChange={(e) => setTopic(e.target.value)}
                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                        />
                                        <Select
                                            value={risk}
                                            onChange={(e) => setRisk(e.target.value as any)}
                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                        >
                                            <option value="normal">Status: Normal</option>
                                            <option value="pantau">Status: Perlu Pantauan</option>
                                            <option value="prioritas">Status: Prioritas PA</option>
                                        </Select>
                                    </div>
                                    <textarea
                                        required
                                        rows={2}
                                        placeholder="Catatan pembimbingan dan rekomendasi tindak lanjut..."
                                        value={note}
                                        onChange={(e) => setNote(e.target.value)}
                                        className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                                    />
                                    <button
                                        type="submit"
                                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Simpan Catatan PA
                                    </button>
                                </form>

                                <div className="space-y-3">
                                    {active.notes.length === 0 ? (
                                        <div className="flex items-center gap-2 text-xs text-[var(--text-3)]">
                                            <Users className="h-4 w-4" /> Belum ada riwayat catatan perwalian.
                                        </div>
                                    ) : (
                                        active.notes.map((n) => (
                                            <div key={n.id} className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-semibold text-[var(--text)]">{n.topic}</span>
                                                    <StatusBadge status={n.risk_level} />
                                                </div>
                                                <p className="mt-1.5 text-xs text-[var(--text-2)]">{n.note}</p>
                                                <div className="mt-2 text-[10px] text-[var(--text-3)]">
                                                    {n.advisor.name} · {formatDateTimeId(n.created_at)}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </SectionCard>
                        ) : null}
                    </div>
                </div>
                )}
            </div>
        </AppShell>
    );
}
