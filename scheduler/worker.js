/**
 * Cloudflare Worker: external scheduler for rsmfcs/epg.
 *
 * Required secret:
 *   GH_TOKEN - fine-grained GitHub token with Actions: Read and write
 *
 * Cron: minute 17 every 6 hours (UTC) = Beijing 02:17 / 08:17 / 14:17 / 20:17
 */
const OWNER = "rsmfcs";
const REPO = "epg";
const WORKFLOW = "epg.yml";
const BRANCH = "main";
const API = "https://api.github.com";

async function github(path, env, options = {}) {
  return fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "epg-external-scheduler",
      ...(options.headers || {}),
    },
  });
}

async function dispatchIfNeeded(env) {
  if (!env.GH_TOKEN) throw new Error("Missing Worker secret: GH_TOKEN");

  // Avoid duplicate builds if GitHub's native schedule also happens to fire.
  const runsResponse = await github(
    `/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW}/runs?per_page=10`,
    env
  );

  if (runsResponse.ok) {
    const data = await runsResponse.json();
    const cutoff = Date.now() - 60 * 60 * 1000;
    const recentScheduledRun = (data.workflow_runs || []).some((run) =>
      run.event === "schedule" &&
      run.created_at &&
      Date.parse(run.created_at) >= cutoff
    );

    if (recentScheduledRun) {
      console.log("Skipped: a native scheduled EPG run started within the last 60 minutes.");
      return;
    }
  } else {
    console.warn(`Could not inspect recent runs (HTTP ${runsResponse.status}); proceeding with dispatch.`);
  }

  const response = await github(
    `/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    env,
    {
      method: "POST",
      body: JSON.stringify({ ref: BRANCH }),
    }
  );

  if (response.status !== 204) {
    const detail = await response.text();
    throw new Error(`GitHub workflow dispatch failed: HTTP ${response.status}: ${detail}`);
  }

  console.log(`Dispatched ${OWNER}/${REPO} workflow ${WORKFLOW} on ${BRANCH}.`);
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
      repository: `${OWNER}/${REPO}`,
      workflow: WORKFLOW,
      cron: "17 */6 * * * UTC",
      beijing_times: ["02:17", "08:17", "14:17", "20:17"],
      token_configured: Boolean(env.GH_TOKEN),
    });
  },
};
