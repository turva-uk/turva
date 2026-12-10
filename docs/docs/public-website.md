# Public website

The public website is the Zensical documentation site, intended to be served at `https://turva.org/` through GitHub Pages. It is separate from the application at `https://test.turva.org/`. The old Cloudflare Worker landing page is not needed.

The docs workflow already builds `docs/` and publishes its artefact to GitHub Pages. Keep Pages' build type as `workflow`; do not switch to a branch deployment. For an Actions-backed site, a `CNAME` file in the artefact is ignored: the custom domain must be configured in the Pages settings, managed here by `terraform/github/pages.tf`.

## Cut over in this order

1. In the `turva-uk` organisation's GitHub Pages settings, verify ownership of `turva.org` using GitHub's generated TXT challenge. Add the supplied TXT record in Cloudflare and keep it after verification. This protects the domain from being claimed by another GitHub account; its verification value must come from GitHub, not from this runbook.
2. Merge the website configuration through review. From up-to-date `main`, import the existing Pages site and inspect a fresh bootstrap plan using the commands below. Obtain administrative approval before applying. This claims `turva.org` for the existing Pages site before its DNS is pointed there.
3. In Cloudflare, replace the old website records for `@` and `www` with the records below. Use **DNS only** (grey cloud) during setup and certificate issuance. Do not keep old website A/AAAA/CNAME records alongside them, and do not change MX, email TXT, the verification TXT or `test.turva.org`. Remove any old Worker custom-domain binding or route still intercepting these website hostnames; the old account's operator may need to release its binding. Public DNS cannot reveal the hidden origin behind an orange-cloud record, so inspect the actual Cloudflare records rather than assume a particular old origin.
4. Check DNS and GitHub's Pages certificate status. Allow time for propagation and issuance, which GitHub says can take up to 24 hours. If CAA records restrict certificate authorities, ensure they permit Let's Encrypt. Do not disable certificate checking to claim success.
5. Once the certificate is ready, inspect and approve a fresh normal Terraform plan/apply to enforce HTTPS. Verify both hostnames over HTTPS, redirects, a deep documentation link and static assets. The Actions workflow publishes subsequent documentation changes automatically after they reach `main`.

GitHub recommends setting the custom domain before pointing DNS at Pages to avoid a domain-takeover window. See [GitHub's custom-domain guidance](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

### Cloudflare records

Replace conflicting **website** records only:

| Type  | Name  | Target               | Proxy    |
| ----- | ----- | -------------------- | -------- |
| A     | `@`   | `185.199.108.153`    | DNS only |
| A     | `@`   | `185.199.109.153`    | DNS only |
| A     | `@`   | `185.199.110.153`    | DNS only |
| A     | `@`   | `185.199.111.153`    | DNS only |
| CNAME | `www` | `turva-uk.github.io` | DNS only |

These are the GitHub Pages addresses in the official guidance checked on 10 December 2026. The `www` target is a hostname, without `/turva/` or a URL scheme. With `turva.org` as the custom domain, GitHub redirects `www.turva.org` to the apex domain.

IPv6 is optional. Remove stale website AAAA records; either leave AAAA absent or configure all four GitHub Pages addresses: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`. Do not use Cloudflare edge IP addresses as origin targets. Do not add wildcard records or point the website at the application server.

### Terraform commands

These commands read or change GitHub settings, not Cloudflare. Run them only under the [administrative settings process](github-settings.md), from merged `main`:

```bash
./s/terraform init
./s/terraform import github_repository_pages.docs turva
./s/terraform plan -var=bootstrap_pages_domain=true
# Inspect the complete plan and obtain approval first.
./s/terraform apply -var=bootstrap_pages_domain=true
```

The explicit bootstrap option retains GitHub's current HTTPS setting while claiming the new domain, rather than trying to enable enforcement before its certificate exists. It is not an instruction to disable TLS. After DNS and the Pages certificate are ready:

```bash
./s/terraform plan
# Inspect the fresh plan and obtain approval first.
./s/terraform apply
```

Normal configuration requires HTTPS. The site has `prevent_destroy` so Terraform cannot casually disable Pages. The wrapper refuses plan/apply until the existing site has been imported; do not recreate it to avoid an import. There may also be unrelated settings drift in the full plan, such as a main-ruleset bypass actor: reconcile it explicitly rather than apply it unnoticed.

## Verify the result

```bash
dig +short turva.org A
dig +short turva.org AAAA
dig +short www.turva.org CNAME
curl -I https://turva.org/
curl -I https://www.turva.org/
curl -I http://turva.org/
```

Expect the GitHub addresses, the Zensical home page with a valid certificate, HTTPS enforcement and a redirect from `www` to `https://turva.org/`. Open `/technical-overview/` directly and refresh it; navigation, search and styles should work without an old `/turva/` path prefix. Confirm that `https://test.turva.org/healthz/` still works independently.

Until the reviewed settings are applied and DNS/certificates are verified, a merged source change alone does not make this cutover complete. Error 1000 indicates a Cloudflare origin-routing problem; changing Zensical content or adding an ignored `CNAME` file alone will not fix it.
