/**
 * Cloudflare Worker: independent hourly watchdog for rsmfcs/epg.
 *
 * Required secret:
 *   GH_TOKEN - fine-grained GitHub token with Actions: Read and write
 *
 * Cron:
 *   57 * * * * UTC (hourly, 10 minutes after the GitHub backup schedule)
 *
 * The EPG GitHub workflow keeps its native six-hour primary and +30m backup
 * schedules. This Worker only dispatches when no successful workflow run
 * completed in the last six hours and no run is currently active.
 */
const OWNER = "rsmfcs";
const REPO = "epg";
const WORKFLOW = "epg.yml";
const BRANCH = "main";
const API = "https://api.github.com";

const SUCCESS_FRESH_MS = 6 * 60 * 60 * 1000;
const FAILURE_COOLDOWN_MS = 60 * 60 * 1000;
const ACTIVE_STATUSES = new Set(["queued", "in_progress", "waiting", "requested"]);

async function github(path, env, options = {}) {
  return fetch(API + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + env.GH_TOKEN,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "epg-external-scheduler",
      ...(options.headers || {}),
    },
  });
}

function runTimestamp(run) {
  const parsed = Date.parse(run.updated_at || run.created_at || "");
  return Number.isFinite(parsed) ? parsed : 0;
}

async function dispatchIfNeeded(env) {
  if (!env.GH_TOKEN) throw new Error("Missing Worker secret: GH_TOKEN");

  const runsResponse = await github(
    "/repos/" + OWNER + "/" + REPO + "/actions/workflows/" + WORKFLOW + "/runs?per_page=30",
    env
  );

  // Fail closed: do not dispatch blindly when GitHub's run history cannot be read.
  if (!runsResponse.ok) {
    const detail = await runsResponse.text();
    throw new Error("Could not inspect GitHub workflow runs: HTTP " + runsResponse.status + ": " + detail);
  }

  const data = await runsResponse.json();
  const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs : [];
  const now = Date.now();

  const activeRun = runs.find((run) => ACTIVE_STATUSES.has(run.status));
  if (activeRun) {
    console.log("Skipped: EPG workflow is already " + activeRun.status + " (run " + activeRun.run_number + ").");
    return;
  }

  const freshSuccess = runs.find((run) =>
    run.conclusion === "success" &&
    runTimestamp(run) >= now - SUCCESS_FRESH_MS
  );

  if (freshSuccess) {
    console.log("Skipped: a successful EPG workflow completed within the last six hours (run " + freshSuccess.run_number + ").");
    return;
  }

  const recentFailure = runs.find((run) =>
    run.status === "completed" &&
    run.conclusion &&
    run.conclusion !== "success" &&
    runTimestamp(run) >= now - FAILURE_COOLDOWN_MS
  );

  if (recentFailure) {
    console.log("Skipped: the latest EPG workflow failed within the last hour (run " + recentFailure.run_number + "); retry will be reconsidered at the next hourly check.");
    return;
  }

  const response = await github(
    "/repos/" + OWNER + "/" + REPO + "/actions/workflows/" + WORKFLOW + "/dispatches",
    env,
    {
      method: "POST",
      body: JSON.stringify({ ref: BRANCH }),
    }
  );

  if (response.status !== 204) {
    const detail = await response.text();
    throw new Error("GitHub workflow dispatch failed: HTTP " + response.status + ": " + detail);
  }

  console.log("Dispatched " + OWNER + "/" + REPO + " workflow " + WORKFLOW + " on " + BRANCH + " because no successful run completed within six hours.");
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(dispatchIfNeeded(env));
  },

  async fetch(request, env) {
    if (request.method !== "GET") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    return Response.json({
      service: "epg-external-scheduler",
      repository: OWNER + "/" + REPO,
      workflow: WORKFLOW,
      cron: "57 * * * * UTC",
      check_interval: "hourly",
      success_freshness_minutes: 360,
      failure_retry_cooldown_minutes: 60,
      beijing_check_time: "每小时第 57 分钟",
      token_configured: Boolean(env.GH_TOKEN),
    });
  },
};
