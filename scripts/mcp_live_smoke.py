#!/usr/bin/env python3
"""Read-only production smoke test for Citiviser's deployed MCP endpoint.

This intentionally uses no user token and performs no data writes. It checks
protocol discovery, the ChatGPT securitySchemes extension, CORS, Supabase
OAuth discovery, and the expected unauthenticated tool challenge.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

MCP_URL = os.environ.get(
    "MCP_URL",
    "https://ckdcdelruphylesnmwjv.supabase.co/functions/v1/mcp",
).rstrip("/")
ORIGIN = os.environ.get("MCP_ORIGIN", "https://chatgpt.com")
AUTH_DISCOVERY_URL = os.environ.get(
    "AUTH_DISCOVERY_URL",
    "https://ckdcdelruphylesnmwjv.supabase.co/.well-known/oauth-authorization-server/auth/v1",
)
TIMEOUT_SECONDS = 20
MAX_RESPONSE_BYTES = 2 * 1024 * 1024


class SmokeFailure(RuntimeError):
    pass


def check(condition: bool, message: str) -> None:
    if not condition:
        raise SmokeFailure(message)


def read_limited(stream: Any) -> bytes:
    payload = stream.read(MAX_RESPONSE_BYTES + 1)
    check(len(payload) <= MAX_RESPONSE_BYTES, "Response exceeded the 2 MiB smoke-test cap")
    return payload


def http_request(
    url: str,
    method: str,
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, Any, bytes]:
    request_headers = {"User-Agent": "Citiviser-MCP-Live-Smoke/1.0"}
    request_headers.update(headers or {})
    body = None if payload is None else json.dumps(payload, separators=(",", ":")).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=body,
        headers=request_headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return response.status, response.headers, read_limited(response)
    except urllib.error.HTTPError as error:
        return error.code, error.headers, read_limited(error)
    except urllib.error.URLError as error:
        raise SmokeFailure(f"{method} request failed for {urllib.parse.urlsplit(url).path}: {error.reason}") from error


def parse_rpc_messages(body: bytes, content_type: str) -> list[dict[str, Any]]:
    text = body.decode("utf-8", errors="strict")
    if "application/json" in content_type.lower():
        try:
            value = json.loads(text)
        except json.JSONDecodeError as error:
            raise SmokeFailure("MCP returned invalid JSON") from error
        check(isinstance(value, dict), "MCP JSON response was not an object")
        return [value]

    messages: list[dict[str, Any]] = []
    for line in text.splitlines():
        if not line.startswith("data:"):
            continue
        item = line[len("data:"):].strip()
        if not item:
            continue
        try:
            value = json.loads(item)
        except json.JSONDecodeError as error:
            raise SmokeFailure("MCP SSE contained an invalid JSON data frame") from error
        if isinstance(value, dict):
            messages.append(value)

    check(messages, "MCP SSE contained no JSON-RPC data frame")
    return messages


def find_rpc_result(
    messages: list[dict[str, Any]],
    request_id: int,
) -> dict[str, Any]:
    message = next((item for item in messages if item.get("id") == request_id), None)
    check(message is not None, f"MCP did not return the JSON-RPC response for request {request_id}")
    check("error" not in message, f"MCP JSON-RPC request {request_id} returned an error")
    result = message.get("result")
    check(isinstance(result, dict), f"MCP request {request_id} returned no result object")
    return result


def rpc_call(
    request_id: int,
    method: str,
    params: dict[str, Any],
    protocol_version: str | None = None,
    session_id: str | None = None,
) -> tuple[dict[str, Any], Any]:
    headers = {
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
        "Origin": ORIGIN,
    }
    if protocol_version:
        headers["MCP-Protocol-Version"] = protocol_version
    if session_id:
        headers["MCP-Session-Id"] = session_id

    status, response_headers, body = http_request(
        MCP_URL,
        "POST",
        {
            "jsonrpc": "2.0",
            "id": request_id,
            "method": method,
            "params": params,
        },
        headers,
    )
    check(status == 200, f"MCP {method} returned HTTP {status}")
    content_type = response_headers.get("Content-Type", "")
    check(
        "text/event-stream" in content_type.lower() or "application/json" in content_type.lower(),
        f"MCP {method} returned an unsupported content type",
    )
    messages = parse_rpc_messages(body, content_type)
    return find_rpc_result(messages, request_id), response_headers


def check_cors() -> None:
    status, headers, _ = http_request(
        MCP_URL,
        "OPTIONS",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers":
                "authorization,content-type,mcp-session-id,mcp-protocol-version",
        },
    )
    check(status in (200, 204), f"MCP CORS preflight returned HTTP {status}")
    allow_origin = headers.get("Access-Control-Allow-Origin", "")
    check(allow_origin in ("*", ORIGIN), "MCP CORS response does not allow ChatGPT's origin")
    allow_methods = {item.strip().upper() for item in headers.get("Access-Control-Allow-Methods", "").split(",")}
    check("POST" in allow_methods, "MCP CORS response does not allow POST")
    allow_headers = {item.strip().lower() for item in headers.get("Access-Control-Allow-Headers", "").split(",")}
    required_headers = {"authorization", "content-type", "mcp-session-id", "mcp-protocol-version"}
    check(required_headers.issubset(allow_headers), "MCP CORS response omits one or more required request headers")
    exposed = {item.strip().lower() for item in headers.get("Access-Control-Expose-Headers", "").split(",")}
    required_exposed = {"www-authenticate", "mcp-session-id", "mcp-protocol-version"}
    check(required_exposed.issubset(exposed), "MCP CORS response does not expose required protocol/auth headers")
    print("PASS CORS preflight: origin, POST, request headers and exposed response headers")


def check_protected_resource_metadata() -> None:
    status, _, body = http_request(
        MCP_URL + "/oauth-protected-resource",
        "GET",
        headers={"Accept": "application/json"},
    )
    check(status == 200, f"Protected-resource metadata returned HTTP {status}")
    try:
        metadata = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise SmokeFailure("Protected-resource metadata was not valid JSON") from error

    check(metadata.get("resource") == MCP_URL, "Protected-resource metadata identifies the wrong resource URL")
    servers = metadata.get("authorization_servers")
    check(isinstance(servers, list) and servers, "Protected-resource metadata has no authorization server")
    check(
        any("ckdcdelruphylesnmwjv.supabase.co/auth/v1" in str(server) for server in servers),
        "Protected-resource metadata does not point to this Supabase Auth server",
    )
    print("PASS RFC 9728 protected-resource metadata")


def check_auth_discovery() -> None:
    status, _, body = http_request(
        AUTH_DISCOVERY_URL,
        "GET",
        headers={"Accept": "application/json"},
    )
    check(status == 200, f"Supabase OAuth discovery returned HTTP {status}")
    try:
        metadata = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise SmokeFailure("Supabase OAuth discovery was not valid JSON") from error

    for field in ("issuer", "authorization_endpoint", "token_endpoint", "jwks_uri"):
        check(bool(metadata.get(field)), f"Supabase OAuth discovery is missing {field}")

    methods = metadata.get("code_challenge_methods_supported", [])
    check("S256" in methods, "Supabase OAuth discovery does not advertise PKCE S256")

    registration_endpoint = metadata.get("registration_endpoint")
    if registration_endpoint:
        print("PASS Supabase OAuth discovery: DCR endpoint advertised")
    else:
        print(
            "::warning title=OAuth DCR not enabled::Supabase OAuth discovery does not advertise "
            "registration_endpoint. Enable Dynamic Client Registration under Authentication > OAuth Server "
            "before connecting ChatGPT or other clients that require DCR."
        )
    if "plain" in methods:
        print(
            "::warning title=PKCE plain also advertised::The authorization server permits plain PKCE as well "
            "as S256. Citiviser clients must use S256."
        )
    print("PASS Supabase OAuth discovery: issuer, authorize/token endpoints, JWKS and S256")


def main() -> int:
    parsed_url = urllib.parse.urlsplit(MCP_URL)
    check(parsed_url.scheme == "https", "MCP_URL must use HTTPS")
    check(parsed_url.path.endswith("/functions/v1/mcp"), "MCP_URL does not point to the expected Supabase MCP path")
    check(not parsed_url.username and not parsed_url.password, "MCP_URL must not contain embedded credentials")

    check_cors()
    check_protected_resource_metadata()
    check_auth_discovery()

    initialize, initialize_headers = rpc_call(
        1,
        "initialize",
        {
            "protocolVersion": "2025-11-25",
            "capabilities": {},
            "clientInfo": {"name": "citiviser-live-smoke", "version": "1.0"},
        },
    )
    server_info = initialize.get("serverInfo", {})
    check(server_info.get("name") == "citiviser", "MCP initialize returned the wrong server identity")
    protocol_version = initialize.get("protocolVersion")
    check(isinstance(protocol_version, str) and protocol_version, "MCP initialize returned no protocol version")
    print(f"PASS MCP initialize: {server_info.get('name')} / protocol {protocol_version}")

    session_id = initialize_headers.get("MCP-Session-Id")
    tools_result, _ = rpc_call(
        2,
        "tools/list",
        {},
        protocol_version=protocol_version,
        session_id=session_id,
    )
    tools = tools_result.get("tools")
    check(isinstance(tools, list), "MCP tools/list did not return a tools array")
    by_name = {tool.get("name"): tool for tool in tools if isinstance(tool, dict)}
    expected_names = {
        "search_venues",
        "get_venue_details",
        "check_availability",
        "get_my_inquiries",
    }
    check(
        set(by_name) == expected_names,
        "Unexpected MCP tool set: missing=" +
        repr(sorted(expected_names - set(by_name))) +
        ", added=" + repr(sorted(set(by_name) - expected_names)),
    )

    required_scopes = {"openid", "offline_access"}
    for name in sorted(expected_names):
        tool = by_name[name]
        schemes = tool.get("securitySchemes")
        oauth_schemes = [
            scheme for scheme in schemes
            if isinstance(scheme, dict) and scheme.get("type") == "oauth2"
        ] if isinstance(schemes, list) else []
        check(
            bool(oauth_schemes),
            f"Tool {name} is missing top-level ChatGPT OAuth securitySchemes",
        )
        check(
            any(
                required_scopes.issubset(set(scheme.get("scopes", [])))
                for scheme in oauth_schemes
                if isinstance(scheme.get("scopes"), list)
            ),
            f"Tool {name} does not declare the required OpenID/refresh scopes",
        )
        annotations = tool.get("annotations")
        check(
            isinstance(annotations, dict) and annotations.get("readOnlyHint") is True,
            f"Tool {name} is not explicitly annotated read-only",
        )
        check(
            annotations.get("destructiveHint") is False,
            f"Tool {name} is not explicitly annotated non-destructive",
        )
    print("PASS MCP tools/list: four expected tools with top-level OAuth securitySchemes")

    # Probe every exposed data tool without Authorization. Each call is
    # intentionally read-only and must fail closed before user data is read.
    anonymous_probes = [
        ("search_venues", {"city": "Delhi", "limit": 1}),
        ("get_venue_details", {"venueId": "live-smoke-nonexistent-venue"}),
        ("check_availability", {
            "venueId": "live-smoke-nonexistent-venue",
            "eventDate": "2099-01-01",
        }),
        ("get_my_inquiries", {"limit": 1}),
    ]
    for offset, (tool_name, arguments) in enumerate(anonymous_probes, start=3):
        result, _ = rpc_call(
            offset,
            "tools/call",
            {"name": tool_name, "arguments": arguments},
            protocol_version=protocol_version,
            session_id=session_id,
        )
        meta = result.get("_meta")
        challenge = meta.get("mcp/www_authenticate") if isinstance(meta, dict) else None
        check(
            result.get("isError") is True and isinstance(challenge, list) and challenge,
            f"Anonymous {tool_name} did not fail closed with the MCP OAuth challenge",
        )
        print(f"PASS anonymous {tool_name}: denied with mcp/www_authenticate; no data read")

    print("PASS live MCP smoke complete (no user data, bookings, payments, or writes were accessed)")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SmokeFailure as error:
        print(f"::error title=Citiviser MCP live smoke failed::{error}")
        raise SystemExit(1)
