<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'oidc' => [
        'mode' => env('OIDC_MODE', 'mock'), // mock | oidc
        'issuer' => env('OIDC_ISSUER', 'https://sso.poltekmi.ac.id'),
        'authorization_endpoint' => env('OIDC_AUTHORIZATION_ENDPOINT'),
        'token_endpoint' => env('OIDC_TOKEN_ENDPOINT'),
        'jwks_uri' => env('OIDC_JWKS_URI'),
        'userinfo_endpoint' => env('OIDC_USERINFO_ENDPOINT'),
        'end_session_endpoint' => env('OIDC_END_SESSION_ENDPOINT'),
        'client_id' => env('OIDC_CLIENT_ID', 'lms-poltekmi-web'),
        'client_secret' => env('OIDC_CLIENT_SECRET'),
        'redirect_uri' => env('OIDC_REDIRECT_URI'),
        'scopes' => env('OIDC_SCOPES', 'openid profile email'),
        'max_session_hours' => (int) env('OIDC_MAX_SESSION_HOURS', 8),
    ],

    'security' => [
        'clamav_enabled' => (bool) env('CLAMAV_ENABLED', false),
        'clamav_binary' => env('CLAMAV_BINARY', 'clamdscan'),
    ],

    'siakad' => [
        'endpoint' => env('SIAKAD_SYNC_ENDPOINT'),
        'token' => env('SIAKAD_API_TOKEN', env('LMS_API_TOKEN')),
    ],

];
