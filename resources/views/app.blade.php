<!DOCTYPE html>
<html lang="id">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="csrf-token" content="{{ csrf_token() }}" />
        <title inertia>LMS Politeknik Mardira Indonesia</title>
        <script>
            (function () {
                try {
                    var theme = localStorage.getItem('poltekmi-theme');
                    if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                        document.documentElement.classList.add('dark');
                    }
                } catch (e) {}
            })();
        </script>
        @viteReactRefresh
        @vite(['resources/css/app.css', 'resources/js/app.tsx'])
        @inertiaHead
    </head>
    <body class="antialiased selection:bg-blue-600 selection:text-white">
        @inertia
    </body>
</html>
