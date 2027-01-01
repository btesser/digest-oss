# Running in the background or on a private server

## Start at login

First complete the interactive setup, save the login and stop the foreground server. In the same project folder, run the following as your own user.

```sh
npm run service -- install
npm run service -- status
npm run doctor
```

This opt-in command registers a per-user launchd agent on macOS or a systemd user service on Linux. It starts the loopback server using your current Node installation, project path and private home. It does not configure a firewall, DNS, public tunnel or domain. Keep the account logged in for normal desktop operation. The service uses a limited PATH. Optional tools such as Docker or Codex must be accessible to the service user.

Run `npm run service -- remove` **before** moving the folder, changing Node paths, updating, or starting in the foreground. Run install again to resume. Removal keeps the journal. If the original path has changed, inspect the existing `local.digest.journal` definition under your login agents or user systemd configuration.

## Phone or private HTTPS host

The default address works only on the host. To use multiple devices, run one copy on an always-on computer you control. Use a private network or VPN and an HTTPS reverse proxy with a certificate your devices trust. Keep the app on loopback. Use a dedicated hostname at the root path. No externally reachable service is needed for local use.

1. On the host, clone the project and run `npm run setup` as an unprivileged user. For a remote server, explicitly choose the journal time zone before setup. Save its generated login.
2. Arrange private DNS and restrict inbound access to your intended devices. Configure your existing HTTPS proxy to forward to `127.0.0.1:4310`. Pass Host, Origin, Authorization and cookies through. Support request bodies of at least 5 MB and timeouts over 90 seconds for photo review. Disable caching and avoid logging request bodies, private URLs, tokens or cookies.
3. Stop the server, then run `npm run phone -- https://journal.example.org` with your actual HTTPS origin. Restart and check that a signed-out request to `/api/journal` returns 401. Changing the origin disconnects any previously paired phones.
4. Visit the HTTPS origin and check that you can save an entry. For the [iPhone and Android apps](../mobile/README.md), choose **Connections → Pair a phone** and scan the code on the phone. Browser users can also use **Add to Home Screen**. The service worker does not cache journal records for offline use.

An example route for an existing Caddy installation is below. Configure your network restrictions and certificate separately. Do not open a public port just to use the phone app.

```caddyfile
journal.example.org {
    reverse_proxy 127.0.0.1:4310
}
```

### Passkeys

After HTTPS is working, set top-level `"passkeys": true` in private settings and restart. Visit `/sign-in` at the configured origin. Enter the initial password, create a passkey and enroll a backup from Settings. Once enrolled, the password no longer authorizes additional passkeys without a signed-in session. Changing the hostname changes where the passkey works.

If all passkeys are lost, use trusted access to the host to stop Digest, rotate the password, and disable passkeys in the private settings. Restart to use the new login. This fallback leaves the original enrolled keys and sessions in the database. To start over with no old keys or sessions, take a backup and follow [restore into a new home](maintenance.md#backup-and-restore) before enabling passkeys there.

## Hosted assistant clients and OAuth

A hosted MCP client must be able to reach the endpoint. If your assistant cannot reach the private network, keep it private and use a local client or file imports. If you deliberately publish a route through a gateway, limit the exposed paths to the required MCP endpoint and discovery route. Keep journal pages and APIs private.

Digest implements a resource server. An external authorization server must handle user sign-in, client registration, consent and token issuance. The static bearer setup in [Connections](connections.md#assistant-access-over-mcp) is sufficient only for clients supporting that method.

1. Configure the authorization server with resource audience `https://journal.example.org/mcp`, scope `digest:mcp` and your single account’s subject. Set the callback required by your assistant client at that server. Register a confidential client for token introspection.
2. Set the HTTPS `origin` and add this top-level object to private settings. Use your issuer and introspection URLs. Replace each placeholder privately. The Basic value is Base64 of the introspection client ID, a colon and its secret.

```json
"oauth": {
  "issuer": "https://identity.example.org",
  "introspection": "https://identity.example.org/introspect",
  "basic": "REPLACE_PRIVATELY",
  "subject": "REPLACE_WITH_YOUR_ACCOUNT_SUBJECT"
}
```

3. Restart. Check `/.well-known/oauth-protected-resource/mcp` for your audience and issuer. An unauthenticated POST to `/mcp` must return 401. Add the endpoint to a compatible client, authorize your account and list tools. Tokens must be active, unexpired, correctly scoped and match the audience and subject.
4. OAuth takes precedence over static MCP tokens. Remove unused static access with `npm run disconnect -- mcp`. Revoke OAuth grants at the issuer and remove the OAuth configuration before retiring the endpoint.

A hosted client may require additional registration, network or origin configuration. Confirm compatibility before making any route reachable. The launcher does not provision a hosted identity provider or a ChatGPT connection.
