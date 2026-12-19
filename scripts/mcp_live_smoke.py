#!/usr/bin/env python3
"""Read-only production MCP smoke checks. No user token, data read, or mutation."""
import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

MCP_URL = os.environ.get(
    "CITIVISER_MCP_URL",
    "https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp",
).rstrip("/")
MCP_ORIGIN = f"{urlsplit(MCP_URL).scheme}://{urlsplit(MCP_URL).netloc}"
ISSUER = f"{MCP_ORIGIN}/auth/v1"
DISCOVERY_URL = f"{MCP_ORIGIN}/.well-known/oauth-authorization-server/auth/v1"
PROTO = "2025-11-25"
EXPECTED_TOOLS = {
    "search_venues", "get_venue_details", "get_venue_media", "get_guest_payment_instructions", "check_availability", "get_my_inquiries",
    "create_inquiry", "get_my_bookings", "submit_utr", "cancel_booking",
    "get_my_preferences", "update_my_preferences", "get_my_notifications",
    "mark_notifications_read", "get_host_inquiries", "submit_quote", "request_venue_claim",
    "get_host_bookings", "confirm_booking", "reject_utr", "get_host_listings",
}
READ_ONLY_TOOLS = {
    "search_venues", "get_venue_details", "get_venue_media",
    "get_guest_payment_instructions", "check_availability", "get_my_inquiries",
    "get_my_bookings", "get_my_preferences", "get_my_notifications",
    "get_host_inquiries", "get_host_bookings", "get_host_listings",
}
EMAIL_SCOPE_TOOLS = {
    "request_venue_claim", "get_host_inquiries", "submit_quote",
    "get_host_bookings", "confirm_booking", "reject_utr", "get_host_listings",
}
DESTRUCTIVE_TOOLS = {"submit_utr", "cancel_booking", "confirm_booking", "reject_utr"}
BASE = {
    "accept": "application/json, text/event-stream",
    "mcp-protocol-version": PROTO,
}
# Supabase middleware advertises this function-local suffix route in WWW-Authenticate.
# Verify the challenge target itself, not only a separately hard-coded metadata URL.
EXPECTED_RESOURCE_METADATA_CHALLENGE = (
    f'resource_metadata="{MCP_URL}/oauth-protected-resource"'
)
failures = 0
warnings = 0


def report(kind, name, detail):
    global failures, warnings
    print(f"[{kind}] {name}: {detail}", flush=True)
    if kind == "FAIL":
        failures += 1
    elif kind == "WARN":
        warnings += 1


def http(url, method="GET", payload=None, headers=None):
    data = payload
    if isinstance(payload, dict):
        data = json.dumps(payload, separators=(",", ":")).encode()
    req = Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urlopen(req, timeout=15) as response:
            return response.status, response.headers, response.read()
    except HTTPError as error:
        return error.code, error.headers, error.read()


def parse(headers, body):
    text = body.decode("utf-8", errors="replace")
    if "text/event-stream" in headers.get("content-type", "").lower():
        for line in text.splitlines():
            if line.startswith("data:"):
                try:
                    value = json.loads(line[5:].strip())
                    return value if isinstance(value, dict) else None
                except json.JSONDecodeError:
                    continue
        return None
    try:
        value = json.loads(text)
        return value if isinstance(value, dict) else None
    except json.JSONDecodeError:
        return None


def post(payload):
    return http(
        MCP_URL, "POST", payload,
        {**BASE, "content-type": "application/json"},
    )


def check(name, ok, detail):
    report("PASS" if ok else "FAIL", name, detail)


def main():
    print(f"Citiviser MCP read-only smoke: {MCP_URL}", flush=True)

    try:
        status, headers, _ = http(
            MCP_URL, "OPTIONS",
            headers={
                "origin": "https://chatgpt.com",
                "access-control-request-method": "POST",
                "access-control-request-headers":
                    "authorization,content-type,mcp-session-id,mcp-protocol-version",
            },
        )
        methods = headers.get("access-control-allow-methods", "").upper()
        check(
            "CORS preflight",
            status == 204 and headers.get("access-control-allow-origin") == "*"
            and "POST" in methods,
            f"HTTP {status}; methods={methods!r}",
        )
    except Exception as error:
        report("FAIL", "CORS preflight", f"{type(error).__name__}: {error}")

    try:
        status, headers, body = http(MCP_URL + "/oauth-protected-resource")
        meta = parse(headers, body)
        ok = (
            status == 200 and meta is not None
            and meta.get("resource") == MCP_URL
            and ISSUER in meta.get("authorization_servers", [])
            and meta.get("bearer_methods_supported") == ["header"]
        )
        check(
            "Protected-resource metadata", ok,
            f"HTTP {status}; resource={meta.get('resource') if meta else None!r}",
        )
    except Exception as error:
        report("FAIL", "Protected-resource metadata", f"{type(error).__name__}: {error}")

    try:
        discovery_url = (
            DISCOVERY_URL
        )
        status, headers, body = http(discovery_url)
        discovery = parse(headers, body)
        grants = discovery.get("grant_types_supported", []) if discovery else []
        pkce = discovery.get("code_challenge_methods_supported", []) if discovery else []
        scopes = discovery.get("scopes_supported", []) if discovery else []
        registration_endpoint = discovery.get("registration_endpoint") if discovery else None
        cimd_supported = discovery.get("client_id_metadata_document_supported") is True if discovery else False
        token_auth_methods = discovery.get("token_endpoint_auth_methods_supported", []) if discovery else []
        allow_pre_registered_client = os.environ.get(
            "CITIVISER_MCP_ALLOW_PRE_REGISTERED_CLIENT"
        ) == "true"
        client_registration_supported = (
            bool(registration_endpoint) or cimd_supported or allow_pre_registered_client
        )
        public_client_auth_supported = "none" in token_auth_methods
        ok = (
            status == 200 and discovery is not None
            and discovery.get("issuer") == ISSUER
            and bool(discovery.get("authorization_endpoint"))
            and bool(discovery.get("token_endpoint"))
            and bool(discovery.get("jwks_uri"))
            and "authorization_code" in grants
            and "refresh_token" in grants
            and "offline_access" in scopes
            and "email" in scopes
            and discovery.get("userinfo_endpoint") == f"{ISSUER}/oauth/userinfo"
            and "S256" in pkce
            and client_registration_supported
            and public_client_auth_supported
        )
        expected_disabled = (
            status == 404
            and os.environ.get("CITIVISER_MCP_EXPECT_OAUTH_SERVER_DISABLED") == "true"
        )
        if expected_disabled:
            report(
                "WARN",
                "OAuth discovery baseline",
                "HTTP 404; the Production OAuth 2.1 Server is disabled or unavailable.",
            )
        else:
            check(
                "OAuth discovery baseline", ok,
                f"HTTP {status}; grants={grants}; PKCE={pkce}; "
                f"registration_endpoint={bool(registration_endpoint)}; "
                f"CIMD={cimd_supported}; token_auth_methods={token_auth_methods}",
            )
        # When OAuth is explicitly expected to be disabled, the 404 body may
        # still be JSON (for example, a gateway error object). Do not interpret
        # that body as authorization-server metadata or fail registration checks.
        if discovery is not None and not expected_disabled:
            if "phone" in scopes:
                report(
                    "WARN",
                    "OIDC phone scope",
                    "The issuer advertises phone. ChatGPT may request advertised OIDC scopes by default; keep Citiviser consent rejecting phone and explicitly narrow oidcScopesSupported in the plugin manifest, then verify the actual authorization request.",
                )
            if not registration_endpoint and not cimd_supported:
                if allow_pre_registered_client:
                    report("WARN", "Client registration", "Neither DCR nor CIMD is advertised; a predefined public OAuth client must be configured manually in ChatGPT.")
                else:
                    report("FAIL", "Client registration", "Neither DCR nor CIMD is advertised; enable DCR or configure a predefined client explicitly.")
            elif not registration_endpoint:
                report("WARN", "DCR", "No registration_endpoint is advertised; CIMD is available.")
            elif not cimd_supported:
                report("WARN", "CIMD", "CIMD is unavailable; ChatGPT will use DCR.")
            if not public_client_auth_supported:
                report("FAIL", "Public OAuth client", "token_endpoint_auth_methods_supported does not include none.")
            if "plain" in pkce:
                report("WARN", "PKCE policy", "Issuer also advertises plain; clients must use S256.")
    except Exception as error:
        report("FAIL", "OAuth discovery baseline", f"{type(error).__name__}: {error}")

    initialized = False
    descriptors = []
    try:
        status, headers, body = post({
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {
                "protocolVersion": PROTO, "capabilities": {},
                "clientInfo": {"name": "citiviser-live-smoke", "version": "1.0.0"},
            },
        })
        response = parse(headers, body)
        initialized = (
            status == 200 and response is not None and "error" not in response
            and response.get("result", {}).get("protocolVersion") == PROTO
            and response.get("result", {}).get("serverInfo", {}).get("name") == "citiviser"
        )
        check(
            "MCP initialize", initialized,
            f"HTTP {status}; protocol={response.get('result', {}).get('protocolVersion') if response else None!r}",
        )
    except Exception as error:
        report("FAIL", "MCP initialize", f"{type(error).__name__}: {error}")

    if initialized:
        try:
            status, _, _ = post({"jsonrpc": "2.0", "method": "notifications/initialized"})
            check("Initialized notification", status in (200, 202, 204), f"HTTP {status}")
        except Exception as error:
            report("FAIL", "Initialized notification", f"{type(error).__name__}: {error}")

        try:
            status, headers, body = post({
                "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {},
            })
            response = parse(headers, body)
            descriptors = response.get("result", {}).get("tools", []) if response else []
            names = {tool.get("name") for tool in descriptors if isinstance(tool, dict)}
            descriptor_errors = []
            if names != EXPECTED_TOOLS:
                descriptor_errors.append(
                    f"tool-name mismatch: missing={sorted(EXPECTED_TOOLS - names)}, "
                    f"unexpected={sorted(names - EXPECTED_TOOLS)}"
                )
            if len(descriptors) != len(EXPECTED_TOOLS):
                descriptor_errors.append(
                    f"descriptor count={len(descriptors)} expected={len(EXPECTED_TOOLS)}"
                )
            for tool in descriptors:
                if not isinstance(tool, dict):
                    descriptor_errors.append("non-object tool descriptor")
                    continue
                name = tool.get("name")
                schemes = tool.get("securitySchemes")
                oauth_schemes = [
                    scheme for scheme in schemes
                    if isinstance(scheme, dict) and scheme.get("type") == "oauth2"
                ] if isinstance(schemes, list) else []
                if not oauth_schemes:
                    descriptor_errors.append(f"{name}: missing top-level OAuth2 security scheme")
                elif not any(
                    {"openid", "offline_access"}.issubset(set(scheme.get("scopes", [])))
                    and (
                        name not in EMAIL_SCOPE_TOOLS
                        or "email" in set(scheme.get("scopes", []))
                    )
                    for scheme in oauth_schemes
                ):
                    descriptor_errors.append(
                        f"{name}: scopes do not satisfy "
                        f"{sorted({'openid', 'offline_access'} | ({'email'} if name in EMAIL_SCOPE_TOOLS else set()))}"
                    )
                annotations = tool.get("annotations", {})
                if annotations.get("readOnlyHint") is not (name in READ_ONLY_TOOLS):
                    descriptor_errors.append(f"{name}: readOnlyHint mismatch")
                if annotations.get("destructiveHint") is not (name in DESTRUCTIVE_TOOLS):
                    descriptor_errors.append(f"{name}: destructiveHint mismatch")
            ok = status == 200 and not descriptor_errors
            check(
                "Tool descriptors",
                ok,
                f"HTTP {status}; tools={sorted(str(x) for x in names)}; "
                f"errors={descriptor_errors}",
            )
        except Exception as error:
            report("FAIL", "Tool descriptors", f"{type(error).__name__}: {error}")

    args = {
        "search_venues": {"limit": 1},
        "get_venue_details": {"venueId": "citiviser-live-smoke-nonexistent"},
        "get_venue_media": {"venueId": "citiviser-live-smoke-nonexistent"},
        "get_guest_payment_instructions": {"leadId": "citiviser-live-smoke-nonexistent"},
        "check_availability": {
            "venueId": "citiviser-live-smoke-nonexistent", "eventDate": "2099-12-31",
        },
        "get_my_inquiries": {"limit": 1},
        "create_inquiry": {
            "venueId": "citiviser-live-smoke-nonexistent",
            "guestName": "Smoke Test",
            "guestPhone": "9876543210",
            "eventDate": "2099-12-31",
            "guestCount": 10,
        },
        "get_my_bookings": {"limit": 1},
        "submit_utr": {
            "leadId": "citiviser-live-smoke-nonexistent",
            "venueId": "citiviser-live-smoke-nonexistent",
            "utr": "ABCDEF123456",
        },
        "cancel_booking": {"bookingId": "citiviser-live-smoke-nonexistent"},
        "get_my_preferences": {},
        "update_my_preferences": {},
        "get_my_notifications": {"limit": 1},
        "mark_notifications_read": {},
        "get_host_inquiries": {"limit": 1},
        "submit_quote": {
            "leadId": "citiviser-live-smoke-nonexistent", "hostQuoteAmount": 1000,
        },
        "get_host_bookings": {"limit": 1},
        "confirm_booking": {"bookingId": "citiviser-live-smoke-nonexistent"},
        "reject_utr": {"bookingId": "citiviser-live-smoke-nonexistent"},
        "get_host_listings": {"limit": 1},
        "request_venue_claim": {
            "venueId": "citiviser-live-smoke-nonexistent",
            "authorityRelationship": "owner",
            "declarationAccepted": True,
        },
    }
    if initialized and descriptors:
        for request_id, name in enumerate(sorted(EXPECTED_TOOLS), 10):
            try:
                status, headers, body = post({
                    "jsonrpc": "2.0", "id": request_id, "method": "tools/call",
                    "params": {"name": name, "arguments": args[name]},
                })
                response = parse(headers, body)
                result = response.get("result", {}) if response else {}
                challenge = result.get("_meta", {}).get("mcp/www_authenticate", [])
                denied = (
                    status == 200 and result.get("isError") is True
                    and isinstance(challenge, list) and len(challenge) == 1
                    and EXPECTED_RESOURCE_METADATA_CHALLENGE in challenge[0]
                    and not result.get("structuredContent")
                )
                check(
                    "Anonymous denial: " + name, denied,
                    f"HTTP {status}; isError={result.get('isError')}; "
                    f"challenge-count={len(challenge) if isinstance(challenge, list) else 0}; "
                    f"metadata-url-matches={bool(challenge and EXPECTED_RESOURCE_METADATA_CHALLENGE in challenge[0])}; "
                    f"structured-data={bool(result.get('structuredContent'))}",
                )
            except Exception as error:
                report("FAIL", "Anonymous denial: " + name, f"{type(error).__name__}: {error}")

    try:
        status, _, _ = http(MCP_URL, "GET", headers=BASE)
        check("Unsupported GET rejection", status == 405, f"HTTP {status}")
    except Exception as error:
        report("FAIL", "Unsupported GET rejection", f"{type(error).__name__}: {error}")

    try:
        status, headers, body = http(
            MCP_URL, "POST", b"{not-json",
            {**BASE, "content-type": "application/json"},
        )
        response = parse(headers, body)
        ok = status == 400 and response is not None and response.get("error", {}).get("code") == -32700
        check("Malformed JSON rejection", ok, f"HTTP {status}")
    except Exception as error:
        report("FAIL", "Malformed JSON rejection", f"{type(error).__name__}: {error}")

    try:
        status, headers, body = post({
            "jsonrpc": "1.0", "id": 77, "method": "tools/list", "params": {},
        })
        response = parse(headers, body)
        ok = status == 400 and response is not None and response.get("error", {}).get("code") == -32600
        check("Invalid JSON-RPC rejection", ok, f"HTTP {status}")
    except Exception as error:
        report("FAIL", "Invalid JSON-RPC rejection", f"{type(error).__name__}: {error}")

    print(
        f"SUMMARY: failures={failures}, warnings={warnings}; "
        "authenticated_oauth=NOT_TESTED; authenticated_booking_writes=NOT_TESTED",
        flush=True,
    )
    return 1 if failures else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (URLError, TimeoutError, OSError) as error:
        print(f"[FAIL] Live endpoint unavailable: {type(error).__name__}: {error}", flush=True)
        sys.exit(1)
