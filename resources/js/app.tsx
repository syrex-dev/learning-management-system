import '../css/app.css';

import { createInertiaApp } from '@inertiajs/react';
import { createRoot } from 'react-dom/client';

const appName = 'LMS Politeknik Mardira Indonesia';

createInertiaApp({
    title: (title) => (title ? `${title} — ${appName}` : appName),
    resolve: async (name) => {
        const pages = import.meta.glob<{ default: React.ComponentType<any> }>('./pages/**/*.tsx');
        const loader = pages[`./pages/${name}.tsx`];
        if (!loader) {
            throw new Error(`Inertia page not found: ./pages/${name}.tsx`);
        }
        const mod = await loader();
        return mod.default;
    },
    setup({ el, App, props }: { el: HTMLElement | null; App: React.ComponentType<any>; props: any }) {
        if (!el) return;
        createRoot(el).render(<App {...props} />);
    },
    progress: {
        color: '#1d4ed8',
        showSpinner: false,
    },
});
