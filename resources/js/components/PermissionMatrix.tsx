import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Lock, Search } from 'lucide-react';
import { cn } from '@/components/ui';

export interface PermissionAction {
    id: number;
    name: string;
    label: string;
    module: string;
    action: string;
    description: string | null;
}

export interface PermissionModuleGroup {
    module: string;
    actions: PermissionAction[];
}

interface Props {
    modules: PermissionModuleGroup[];
    selected: string[];
    allowed: string[];
    disabled?: boolean;
    className?: string;
    onChange: (nextPermissions: string[]) => void;
}

export default function PermissionMatrix({
    modules,
    selected,
    allowed,
    disabled = false,
    className,
    onChange,
}: Props) {
    const [permSearch, setPermSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

    const selectedSet = useMemo(() => new Set(selected), [selected]);
    const allowedSet = useMemo(() => new Set(allowed), [allowed]);

    const allPermissionNames = useMemo(
        () => modules.flatMap((m) => m.actions.map((a) => a.name)),
        [modules],
    );

    const filteredModules = useMemo(() => {
        const q = permSearch.trim().toLowerCase();
        return modules
            .map((m) => {
                const matchModuleName = q !== '' && m.module.toLowerCase().includes(q);
                const matchedActions = m.actions.filter((a) => {
                    const isChecked = selectedSet.has(a.name);
                    if (statusFilter === 'enabled' && !isChecked) return false;
                    if (statusFilter === 'disabled' && isChecked) return false;
                    if (!q || matchModuleName) return true;
                    return (
                        a.label.toLowerCase().includes(q) ||
                        a.name.toLowerCase().includes(q) ||
                        (a.description ?? '').toLowerCase().includes(q)
                    );
                });
                return { ...m, actions: matchedActions };
            })
            .filter((m) => m.actions.length > 0);
    }, [modules, permSearch, statusFilter, selectedSet]);

    const viewPermOf = (mod: PermissionModuleGroup): string | null => {
        const viewAct = mod.actions.find((a) => a.action === 'view');
        return viewAct?.name ?? null;
    };

    const apply = (next: Set<string>) => {
        onChange(Array.from(next));
    };

    const handleToggle = (mod: PermissionModuleGroup, act: PermissionAction, checked: boolean) => {
        if (disabled || !allowedSet.has(act.name)) return;
        const next = new Set(selectedSet);

        if (checked) {
            next.add(act.name);
            const viewPerm = viewPermOf(mod);
            if (act.action !== 'view' && viewPerm && allowedSet.has(viewPerm)) {
                next.add(viewPerm);
            }
        } else {
            next.delete(act.name);
            if (act.action === 'view') {
                mod.actions.forEach((item) => {
                    if (item.action !== 'view') {
                        next.delete(item.name);
                    }
                });
            }
        }

        apply(next);
    };

    const toggleRow = (mod: PermissionModuleGroup, enable: boolean) => {
        if (disabled) return;
        const next = new Set(selectedSet);
        mod.actions.forEach((act) => {
            if (!allowedSet.has(act.name)) return;
            if (enable) next.add(act.name);
            else next.delete(act.name);
        });
        apply(next);
    };

    const toggleAll = (enable: boolean) => {
        if (disabled) return;
        if (!enable) {
            onChange([]);
            return;
        }
        onChange(allPermissionNames.filter((name) => allowedSet.has(name)));
    };

    const allCollapsed = filteredModules.length > 0 && filteredModules.every((m) => collapsed[m.module]);

    const toggleCollapseAll = () => {
        const next: Record<string, boolean> = {};
        const target = !allCollapsed;
        modules.forEach((m) => {
            next[m.module] = target;
        });
        setCollapsed(next);
    };

    return (
        <div className={cn('overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]', className)}>
            {/* Toolbar: Search + Quick Status Filter + Bulk Controls */}
            <div className="flex flex-col gap-2.5 border-b border-[var(--border)] bg-[var(--surface-2)]/45 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <div className="relative min-w-0 flex-1 sm:flex-none">
                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                        <input
                            type="search"
                            value={permSearch}
                            onChange={(e) => setPermSearch(e.target.value)}
                            placeholder="Cari izin atau modul..."
                            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pr-2.5 pl-8 text-xs focus:border-[var(--accent)] focus:outline-none sm:w-56"
                        />
                    </div>

                    <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
                        {(
                            [
                                ['all', 'Semua'],
                                ['enabled', `Aktif (${allPermissionNames.filter((n) => selectedSet.has(n)).length})`],
                                ['disabled', `Nonaktif (${allPermissionNames.filter((n) => !selectedSet.has(n)).length})`],
                            ] as const
                        ).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => setStatusFilter(id)}
                                className={cn(
                                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                                    statusFilter === id
                                        ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                        : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={toggleCollapseAll}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                        title={allCollapsed ? 'Bentangkan semua domain' : 'Ringkas semua domain'}
                    >
                        {allCollapsed ? <ChevronsUpDown className="h-3.5 w-3.5" /> : <ChevronsDownUp className="h-3.5 w-3.5" />}
                        {allCollapsed ? 'Buka Semua' : 'Ringkas'}
                    </button>

                    {!disabled && (
                        <>
                            <button
                                type="button"
                                onClick={() => toggleAll(true)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                <Check className="h-3.5 w-3.5" /> Pilih Semua
                            </button>
                            <button
                                type="button"
                                onClick={() => toggleAll(false)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                            >
                                Kosongkan
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Domain Groups (Flows naturally with page; zero double nested scrollbars) */}
            <div className="divide-y divide-[var(--border)]">
                {filteredModules.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--text-3)]">
                        Tidak ada izin yang cocok dengan filter saat ini.
                    </div>
                ) : (
                    filteredModules.map((mod) => {
                        const origMod = modules.find((m) => m.module === mod.module) ?? mod;
                        const checkedInRow = origMod.actions.filter((a) => selectedSet.has(a.name)).length;
                        const totalInRow = origMod.actions.length;
                        const isFull = checkedInRow === totalInRow && totalInRow > 0;
                        const isCollapsed = Boolean(collapsed[mod.module]) && permSearch.trim() === '';

                        return (
                            <div key={mod.module} className="bg-[var(--surface)]">
                                {/* Accordion Domain Header */}
                                <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg)]/55 px-4 py-2.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCollapsed((prev) => ({
                                                ...prev,
                                                [mod.module]: !prev[mod.module],
                                            }))
                                        }
                                        className="flex min-w-0 items-center gap-2 text-left"
                                    >
                                        {isCollapsed ? (
                                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" />
                                        ) : (
                                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" />
                                        )}
                                        <span className="truncate text-xs font-semibold text-[var(--text)]">{mod.module}</span>
                                        <span
                                            className={cn(
                                                'rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold',
                                                isFull
                                                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                                    : checkedInRow > 0
                                                      ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                      : 'bg-[var(--surface-2)] text-[var(--text-3)]',
                                            )}
                                        >
                                            {checkedInRow}/{totalInRow}
                                        </span>
                                    </button>

                                    {!disabled && (
                                        <div className="flex items-center gap-1 text-[11px]">
                                            <button
                                                type="button"
                                                disabled={isFull}
                                                onClick={() => toggleRow(origMod, true)}
                                                className="inline-flex h-7 items-center rounded-md px-2 font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-soft)] disabled:opacity-40"
                                            >
                                                Aktifkan Modul
                                            </button>
                                            <button
                                                type="button"
                                                disabled={checkedInRow === 0}
                                                onClick={() => toggleRow(origMod, false)}
                                                className="inline-flex h-7 items-center rounded-md px-2 text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] disabled:opacity-40"
                                            >
                                                Reset
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {/* Clean Capability Switches */}
                                {!isCollapsed && (
                                    <div className="grid gap-1.5 px-4 py-3 sm:grid-cols-2">
                                        {mod.actions.map((act) => {
                                            const checked = selectedSet.has(act.name);
                                            const isAllowed = allowedSet.has(act.name);
                                            const isDisabled = disabled || !isAllowed;

                                            return (
                                                <button
                                                    key={act.name}
                                                    type="button"
                                                    role="switch"
                                                    aria-checked={checked}
                                                    disabled={isDisabled}
                                                    title={
                                                        !isAllowed
                                                            ? `${act.description ?? act.name} (Di luar batas wewenang peran Anda)`
                                                            : (act.description ?? act.name)
                                                    }
                                                    onClick={() => handleToggle(origMod, act, !checked)}
                                                    className={cn(
                                                        'group flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors',
                                                        isDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
                                                        !isAllowed && 'opacity-60',
                                                        checked
                                                            ? 'border-[var(--accent)]/35 bg-[var(--accent-soft)]/50'
                                                            : 'border-transparent bg-[var(--bg)]/60 hover:border-[var(--border)] hover:bg-[var(--surface-2)]/50',
                                                    )}
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5">
                                                            <span
                                                                className={cn(
                                                                    'truncate text-xs',
                                                                    checked ? 'font-semibold text-[var(--text)]' : 'font-medium text-[var(--text-2)]',
                                                                )}
                                                            >
                                                                {act.label}
                                                            </span>
                                                            {!isAllowed && <Lock className="h-3 w-3 shrink-0 text-[var(--text-3)]" />}
                                                        </div>
                                                    </div>

                                                    {/* Accessible Switch Indicator */}
                                                    <span
                                                        className={cn(
                                                            'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors',
                                                            checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]',
                                                        )}
                                                    >
                                                        <span
                                                            className={cn(
                                                                'h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-150',
                                                                checked ? 'translate-x-4' : 'translate-x-0',
                                                            )}
                                                        />
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}
