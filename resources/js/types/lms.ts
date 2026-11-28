export type UserRole =
    | 'mahasiswa'
    | 'dosen'
    | 'kaprodi'
    | 'dosen_pa'
    | 'admin_akademik'
    | 'admin_sistem'
    | (string & {});

export interface AuthUser {
    id: number;
    name: string;
    email: string;
    avatar_url?: string | null;
    identifier: string;
    role: UserRole;
    role_label: string;
    role_level: number;
    permissions: string[];
    prodi: string | null;
    semester: number | null;
    sso_sub: string;
    privacy_accepted_at: string | null;
    is_active: boolean;
}

export interface NotificationItem {
    id: number;
    title: string;
    body: string;
    category: string;
    action_url: string | null;
    read_at: string | null;
    created_at: string;
}

export interface QuickClassItem {
    id: number;
    code: string;
    name: string;
}

export interface QuickDeadlineItem {
    id: number;
    kind: 'tugas' | 'kuis';
    class_code: string;
    title: string;
    url: string;
}

export interface SharedProps {
    auth: {
        user: AuthUser | null;
        sso_session: {
            provider: string;
            client_id: string;
            auth_time: string | null;
        };
    };
    activePeriod: {
        id: number;
        code: string;
        name: string;
    } | null;
    quickClasses: QuickClassItem[];
    quickDeadlines?: QuickDeadlineItem[];
    notifications: {
        unread_count: number;
        items: NotificationItem[];
    };
    flash: {
        success?: string | null;
        error?: string | null;
        warning?: string | null;
        dev_otp?: string | null;
    };
    [key: string]: unknown;
}
