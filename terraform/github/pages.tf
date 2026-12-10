# The existing Actions-backed Zensical site becomes the public website.
# Import it before planning; do not recreate the site or manage the repository.
variable "bootstrap_pages_domain" {
  type        = bool
  default     = false
  description = "Retain the current HTTPS setting while first claiming the domain; return to false after DNS and the Pages certificate are ready."
}

resource "github_repository_pages" "docs" {
  repository     = data.github_repository.turva.name
  build_type     = "workflow"
  cname          = "turva.org"
  public         = true
  https_enforced = var.bootstrap_pages_domain ? null : true

  lifecycle {
    prevent_destroy = true
  }
}
