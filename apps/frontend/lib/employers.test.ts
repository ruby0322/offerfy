import assert from "node:assert/strict";
import test from "node:test";
import {
  employerHref,
  employerRolesHref,
  employerSlug,
  EMPLOYER_ROLES_PER_PAGE,
} from "./employers";

// These pairs are the contract with the backend's own fold
// (services/jobs/employers.py, pinned by test_jobs_employers.py). If one side
// changes, every employer link on the board 404s.
test("the fold matches the backend's, case, spaces and punctuation alike", () => {
  assert.equal(employerSlug("Anthropic"), "anthropic");
  assert.equal(employerSlug("Scale AI"), "scale-ai");
  assert.equal(employerSlug("xAI"), "xai");
  assert.equal(employerSlug("Grafana Labs"), "grafana-labs");
  assert.equal(employerSlug("N26"), "n26");
  assert.equal(employerSlug("  Delivery Hero  "), "delivery-hero");
});

test("a name with no ascii alphanumerics yields no slug and no link", () => {
  assert.equal(employerSlug("台積電"), "");
  assert.equal(employerHref("台積電"), null);
});

test("href is the employer page's path", () => {
  assert.equal(employerHref("Together AI"), "/jobs/employers/together-ai");
});

test("a hub page URL is a clean path, so robots.txt's /*? rule does not touch it", () => {
  assert.equal(employerRolesHref("anthropic", 1), "/jobs/employers/anthropic/roles/1");
  assert.equal(employerRolesHref("trend-micro", 12), "/jobs/employers/trend-micro/roles/12");
  assert.ok(!employerRolesHref("anthropic", 2).includes("?"));
});

test("the hub page size matches the backend's own list cap", () => {
  // LIST_MAX in apps/backend/app/routers/jobs.py. A larger number here would
  // be refused with a 422 and the hub would render empty.
  assert.equal(EMPLOYER_ROLES_PER_PAGE, 100);
});
