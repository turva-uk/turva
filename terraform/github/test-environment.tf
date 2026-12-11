# Only trusted workflow control on main receives the restricted test-host key.
# Source branches/PRs are chosen separately and built without these secrets.
resource "github_repository_environment" "turva_test" {
  repository        = data.github_repository.turva.name
  environment       = "turva-test"
  can_admins_bypass = false

  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "turva_test_main" {
  repository     = data.github_repository.turva.name
  environment    = github_repository_environment.turva_test.environment
  branch_pattern = "main"
}
