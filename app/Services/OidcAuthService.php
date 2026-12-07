<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class OidcAuthService
{
    public static function isExternalOidcEnabled(): bool
    {
        return config('services.oidc.mode', 'mock') === 'oidc'
            && ! empty(config('services.oidc.issuer'));
    }

    /**
     * Generate PKCE verifier, S256 code_challenge, state, and nonce.
     *
     * @return array{code_verifier: string, code_challenge: string, code_challenge_method: string, state: string, nonce: string}
     */
    public static function generatePkceChallenge(): array
    {
        $verifier = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');

        return [
            'code_verifier' => $verifier,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
            'state' => Str::random(32),
            'nonce' => Str::random(32),
        ];
    }

    /**
     * Fetch and cache OIDC Discovery metadata (.well-known/openid-configuration).
     *
     * @return array<string, mixed>
     */
    public static function discovery(): array
    {
        $issuer = rtrim((string) config('services.oidc.issuer'), '/');

        return Cache::remember('oidc_discovery_'.md5($issuer), 3600, function () use ($issuer) {
            $resp = Http::timeout(8)->get("{$issuer}/.well-known/openid-configuration");
            if (! $resp->successful()) {
                return [];
            }

            return $resp->json() ?? [];
        });
    }

    public static function buildAuthorizeUrl(array $pkce): string
    {
        $discovery = self::discovery();
        $endpoint = config('services.oidc.authorization_endpoint')
            ?: ($discovery['authorization_endpoint'] ?? rtrim((string) config('services.oidc.issuer'), '/').'/authorize');

        $query = http_build_query([
            'response_type' => 'code',
            'client_id' => config('services.oidc.client_id'),
            'redirect_uri' => config('services.oidc.redirect_uri') ?: url('/sso/callback'),
            'scope' => config('services.oidc.scopes', 'openid profile email'),
            'state' => $pkce['state'],
            'nonce' => $pkce['nonce'],
            'code_challenge' => $pkce['code_challenge'],
            'code_challenge_method' => 'S256',
        ]);

        return "{$endpoint}?{$query}";
    }

    /**
     * Exchange authorization code + PKCE code_verifier at the IdP token endpoint and decode claims.
     *
     * @return array{claims: array<string, mixed>, id_token: string|null}
     */
    public static function exchangeCode(string $code, string $codeVerifier, ?string $expectedNonce = null): array
    {
        $discovery = self::discovery();
        $tokenEndpoint = config('services.oidc.token_endpoint')
            ?: ($discovery['token_endpoint'] ?? rtrim((string) config('services.oidc.issuer'), '/').'/oauth/token');

        $payload = [
            'grant_type' => 'authorization_code',
            'code' => $code,
            'redirect_uri' => config('services.oidc.redirect_uri') ?: url('/sso/callback'),
            'client_id' => config('services.oidc.client_id'),
            'code_verifier' => $codeVerifier,
        ];

        if ($secret = config('services.oidc.client_secret')) {
            $payload['client_secret'] = $secret;
        }

        $resp = Http::asForm()->timeout(10)->post($tokenEndpoint, $payload);
        if (! $resp->successful()) {
            throw new \RuntimeException('Gagal menukar authorization code ke IdP OIDC (HTTP '.$resp->status().').');
        }

        $data = $resp->json() ?? [];
        $idToken = $data['id_token'] ?? null;
        if (! $idToken) {
            throw new \RuntimeException('Respons IdP OIDC tidak menyertakan id_token.');
        }

        $claims = self::verifyJwt(
            $idToken,
            $discovery['jwks_uri'] ?? config('services.oidc.jwks_uri'),
            $discovery['issuer'] ?? config('services.oidc.issuer'),
            config('services.oidc.client_id')
        );
        if ($expectedNonce !== null && ($claims['nonce'] ?? null) !== $expectedNonce) {
            throw new \RuntimeException('Nonce pada id_token tidak cocok.');
        }

        return [
            'claims' => $claims,
            'id_token' => $idToken,
        ];
    }

    /**
     * Verify a JWT token (header.payload.signature) using JWKS RS256 public key, issuer, and audience checks.
     *
     * @return array<string, mixed>
     */
    public static function verifyJwt(
        string $jwt,
        ?string $jwksUri = null,
        ?string $expectedIssuer = null,
        ?string $expectedAudience = null,
        bool $requireSignature = false,
        bool $forbidNonce = false,
    ): array {
        $parts = explode('.', $jwt);
        if (count($parts) !== 3) {
            throw new \RuntimeException('Format JWT tidak valid.');
        }

        [$headB64, $bodyB64, $sigB64] = $parts;
        $header = json_decode(self::base64UrlDecode($headB64), true);
        $claims = json_decode(self::base64UrlDecode($bodyB64), true);

        if (! is_array($header) || ! is_array($claims)) {
            throw new \RuntimeException('Payload JWT tidak dapat didekode.');
        }

        if ($forbidNonce && array_key_exists('nonce', $claims)) {
            throw new \RuntimeException('logout_token tidak boleh menyertakan klaim nonce.');
        }

        if (! isset($claims['exp']) && ($requireSignature || self::isExternalOidcEnabled())) {
            throw new \RuntimeException('Token JWT wajib menyertakan klaim exp.');
        }

        if (isset($claims['exp']) && (int) $claims['exp'] < time()) {
            throw new \RuntimeException('Token JWT telah kedaluwarsa.');
        }

        if (isset($claims['nbf']) && (int) $claims['nbf'] > (time() + 60)) {
            throw new \RuntimeException('Token JWT belum berlaku (nbf).');
        }

        if ($expectedIssuer !== null && $expectedIssuer !== '') {
            if (! isset($claims['iss']) && ($requireSignature || self::isExternalOidcEnabled())) {
                throw new \RuntimeException('Token JWT wajib menyertakan klaim iss.');
            }
            if (isset($claims['iss']) && rtrim((string) $claims['iss'], '/') !== rtrim($expectedIssuer, '/')) {
                throw new \RuntimeException('Issuer (iss) token OIDC tidak sesuai.');
            }
        }

        if ($expectedAudience !== null && $expectedAudience !== '') {
            if (! isset($claims['aud']) && ($requireSignature || self::isExternalOidcEnabled())) {
                throw new \RuntimeException('Token JWT wajib menyertakan klaim aud.');
            }
            if (isset($claims['aud'])) {
                $audList = is_array($claims['aud']) ? $claims['aud'] : [$claims['aud']];
                if (! in_array($expectedAudience, $audList, true)) {
                    throw new \RuntimeException('Audience (aud) token OIDC tidak sesuai.');
                }
            }
        }

        if (! $jwksUri && ($requireSignature || self::isExternalOidcEnabled())) {
            throw new \RuntimeException('Konfigurasi jwks_uri IdP OIDC belum tersedia untuk memverifikasi tanda tangan token.');
        }

        if ($jwksUri) {
            if (($header['alg'] ?? '') !== 'RS256') {
                throw new \RuntimeException('Algoritma tanda tangan JWT wajib RS256.');
            }
            $kid = $header['kid'] ?? null;
            $pem = self::resolveJwksPem($jwksUri, $kid);
            if ($pem === null) {
                throw new \RuntimeException('Kunci publik JWKS tidak ditemukan untuk memverifikasi tanda tangan token.');
            }
            $signature = self::base64UrlDecode($sigB64);
            $verified = openssl_verify("{$headB64}.{$bodyB64}", $signature, $pem, OPENSSL_ALGO_SHA256);
            if ($verified !== 1) {
                throw new \RuntimeException('Verifikasi tanda tangan RSA256 JWT gagal.');
            }
        }

        return $claims;
    }

    /**
     * Resolve user from verified OIDC claims (`sub`, `preferred_username`, `email`).
     * Prioritizes `sso_sub` strictly before falling back to identifier or verified email.
     */
    public static function resolveUserFromClaims(array $claims): ?User
    {
        $sub = isset($claims['sub']) ? trim((string) $claims['sub']) : '';
        if ($sub !== '') {
            $bySub = User::query()->where('sso_sub', $sub)->first();
            if ($bySub) {
                return $bySub;
            }
        }

        $username = $claims['preferred_username'] ?? ($claims['nim'] ?? ($claims['nidn'] ?? null));
        if (is_string($username) && trim($username) !== '') {
            $byIdentifier = User::query()->where('identifier', trim($username))->first();
            if ($byIdentifier) {
                if ($sub !== '' && empty($byIdentifier->sso_sub)) {
                    $byIdentifier->update(['sso_sub' => $sub]);
                }

                return $byIdentifier;
            }
        }

        $email = isset($claims['email']) ? strtolower(trim((string) $claims['email'])) : '';
        $emailVerified = ($claims['email_verified'] ?? false) === true;
        if ($email !== '' && $emailVerified) {
            $byEmail = User::query()->where('email', $email)->first();
            if ($byEmail) {
                if ($sub !== '' && empty($byEmail->sso_sub)) {
                    $byEmail->update(['sso_sub' => $sub]);
                }

                return $byEmail;
            }
        }

        return null;
    }

    private static function resolveJwksPem(string $jwksUri, ?string $kid): ?string
    {
        $jwks = Cache::remember('oidc_jwks_'.md5($jwksUri), 3600, function () use ($jwksUri) {
            $res = Http::timeout(8)->get($jwksUri);

            return $res->successful() ? ($res->json() ?? []) : [];
        });

        $keys = $jwks['keys'] ?? [];
        foreach ($keys as $jwk) {
            if ($kid && ($jwk['kid'] ?? null) !== $kid) {
                continue;
            }
            if (! empty($jwk['x5c'][0])) {
                $cert = chunk_split($jwk['x5c'][0], 64, "\n");

                return "-----BEGIN CERTIFICATE-----\n{$cert}-----END CERTIFICATE-----\n";
            }
            if (($jwk['kty'] ?? '') === 'RSA' && ! empty($jwk['n']) && ! empty($jwk['e'])) {
                return self::rsaJwkToPem($jwk['n'], $jwk['e']);
            }
        }

        return null;
    }

    private static function rsaJwkToPem(string $nB64, string $eB64): ?string
    {
        $modulus = self::base64UrlDecode($nB64);
        $exponent = self::base64UrlDecode($eB64);
        if ($modulus === '' || $exponent === '') {
            return null;
        }

        $modulus = "\x00".$modulus;
        $modEncoded = "\x02".self::asn1Length(strlen($modulus)).$modulus;
        $expEncoded = "\x02".self::asn1Length(strlen($exponent)).$exponent;
        $seq = "\x30".self::asn1Length(strlen($modEncoded.$expEncoded)).$modEncoded.$expEncoded;

        $bitString = "\x03".self::asn1Length(strlen($seq) + 1)."\x00".$seq;
        $algId = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $spki = "\x30".self::asn1Length(strlen($algId.$bitString)).$algId.$bitString;

        return "-----BEGIN PUBLIC KEY-----\n".chunk_split(base64_encode($spki), 64, "\n")."-----END PUBLIC KEY-----\n";
    }

    private static function asn1Length(int $length): string
    {
        if ($length < 0x80) {
            return chr($length);
        }
        $bytes = ltrim(pack('N', $length), "\x00");

        return chr(0x80 | strlen($bytes)).$bytes;
    }

    private static function base64UrlDecode(string $input): string
    {
        $padded = strtr($input, '-_', '+/');
        $mod = strlen($padded) % 4;
        if ($mod > 0) {
            $padded .= str_repeat('=', 4 - $mod);
        }

        return base64_decode($padded) ?: '';
    }
}
