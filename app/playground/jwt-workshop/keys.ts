// Generated once with node:crypto (2048-bit RSA). The private keys were thrown away on purpose:
// in the game, nobody (not even the game) can sign a new RS256 token. That is the point of a private key.
// jwt.test.ts checks this token and these keys again with node:crypto, independent of the game code.

import { SIM_NOW } from "./consts";

export const KID_CURRENT = "key-2024-02";
export const KID_OLD = "key-2023-11";

export const PUBLIC_PEM_CURRENT = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApaPqBDsbFNJvut1tN6KY
+ntSJUNiyIQNaQ1I8C8oil30NniFNtJF2i8O5liPg2A5L/99qE4mFmA30G+zD0sf
2QpicFhjaBnTJCcE6MFcGCwZqZswQRjPx5+0i6YaTgrvn66hGYfUxTw1qWgX0sXo
5VVg4evzPofQeahvGlRH6Fneieh5al34XQ5kLeUxAVvwQrmmK9lQ3Xqcp3dkPiAB
Rfzr0A7ws1l8SS7Kd1DxIo0sszYlRWYdUeI8EjnGnw+qdDcEwziDLIv8wDVEjqLB
oAWuNbZaxnZwgkx1bbkvLJ84R0VzzSEiBLl+UxQ0z62PoUfXgPHxwmqKAFv2wE/0
qQIDAQAB
-----END PUBLIC KEY-----
`;
export const PUBLIC_PEM_OLD = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA7JDU/xLkzERJp64Ybvvf
1hj5K/mbc/XdOiWgArLjov5havjNcdq1lQdRJ4PiqHcyehGhg++eXrTCDyrrEhCN
n5jvXg7MszcOfhRYKABj9v0MPUkF3+xBMVN+F0KRE1aNmX1Ejwd47BfWzWI+dgXU
AAB8S7qZcQATdj/TQItAUjXJ+vaLV5ZF77GWvHiAT7Gkc8fjIem1qXv6uIkw+u0y
iKt+yXcmQ28JncN7hd7NYhuvmngqdlyTyAwpMzrYXbB0aWU54emq3f5Ljl+g9eNN
OLWY3i4oHLiczNdDiN2bPUCQCVHDyvs+iKLbrSA4IRZQBD9M7D7yuPecvcwMidUr
1QIDAQAB
-----END PUBLIC KEY-----
`;

export type PublicJwk = { kty: "RSA"; kid: string; use: "sig"; alg: "RS256"; n: string; e: string };

/** What an issuer publishes at /.well-known/jwks.json */
export const JWKS: { keys: PublicJwk[] } = {
    keys: [
        {"kty":"RSA","kid":"key-2023-11","use":"sig","alg":"RS256","n":"7JDU_xLkzERJp64Ybvvf1hj5K_mbc_XdOiWgArLjov5havjNcdq1lQdRJ4PiqHcyehGhg--eXrTCDyrrEhCNn5jvXg7MszcOfhRYKABj9v0MPUkF3-xBMVN-F0KRE1aNmX1Ejwd47BfWzWI-dgXUAAB8S7qZcQATdj_TQItAUjXJ-vaLV5ZF77GWvHiAT7Gkc8fjIem1qXv6uIkw-u0yiKt-yXcmQ28JncN7hd7NYhuvmngqdlyTyAwpMzrYXbB0aWU54emq3f5Ljl-g9eNNOLWY3i4oHLiczNdDiN2bPUCQCVHDyvs-iKLbrSA4IRZQBD9M7D7yuPecvcwMidUr1Q","e":"AQAB"},
        {"kty":"RSA","kid":"key-2024-02","use":"sig","alg":"RS256","n":"paPqBDsbFNJvut1tN6KY-ntSJUNiyIQNaQ1I8C8oil30NniFNtJF2i8O5liPg2A5L_99qE4mFmA30G-zD0sf2QpicFhjaBnTJCcE6MFcGCwZqZswQRjPx5-0i6YaTgrvn66hGYfUxTw1qWgX0sXo5VVg4evzPofQeahvGlRH6Fneieh5al34XQ5kLeUxAVvwQrmmK9lQ3Xqcp3dkPiABRfzr0A7ws1l8SS7Kd1DxIo0sszYlRWYdUeI8EjnGnw-qdDcEwziDLIv8wDVEjqLBoAWuNbZaxnZwgkx1bbkvLJ84R0VzzSEiBLl-UxQ0z62PoUfXgPHxwmqKAFv2wE_0qQ","e":"AQAB"},
    ],
};

/** A real RS256 token signed by the current key. Valid from SIM_NOW - 60 to SIM_NOW + 900. */
export const RS256_SAMPLE = "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImtleS0yMDI0LTAyIn0.eyJpc3MiOiJodHRwczovL2F1dGguamF2aXouZGV2Iiwic3ViIjoidXNlci00MiIsImF1ZCI6Im9yZGVycy1hcGkiLCJyb2xlIjoidXNlciIsImlhdCI6MTc2NzIyNTU0MCwiZXhwIjoxNzY3MjI2NTAwLCJqdGkiOiJycy1kZW1vLTEifQ.fu8yiVDV-8Bur0qAgoZbyQAbvgE5ZDpegshSzeOZDpj_YuWko3qEBfd9BUUWiw6o25QA7Rl-r1DJLpSYXI9sOiZDEfwc7kH6cxFCThzuJW4u6M5bgJHVjWTlLYWcgcvuJnxK-MwC9wyW_isCmdvzDIGSHvXNmKAqSuurDivTZqxhvhBmmCpNyEaM1nRZRAuFTTLWpk-B99x_uErgkjTlvE7DAXjfi1bM4IouehiJNVcey6KYPLoKNe3nKmqi_cy2UioEHmQQvq9umMfyRwh-Du-XpO4pttUEfBuKMXIvWTDeVvuKqO-gWxVqrKUSpRUH_B-pPGx2840t_vWwzWdZaw";
export const RS256_SAMPLE_VALID = { iat: SIM_NOW - 60, exp: SIM_NOW + 900 };
