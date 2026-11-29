
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Octokit } from "@octokit/core";
import { createAppAuth } from "@octokit/auth-app";

const appId = process.env.GITHUB_APP_ID;

const privateKeyPath = path.resolve(
  process.env.GITHUB_PRIVATE_KEY_PATH ||
    "./secrets/github-app.pem"
);

const privateKey = fs.readFileSync(
  privateKeyPath,
  "utf8"
);

const app = new Octokit({
  authStrategy: createAppAuth,
  auth: {
    appId,
    privateKey,
  },
});

export async function getInstallations() {
  const response = await app.request(
    "GET /app/installations"
  );

  return response.data;
}

export async function getRepositories(installationId) {
  const octokit = new Octokit({
    authStrategy: createAppAuth,
    auth: {
      appId,
      privateKey,
      installationId,
    },
  });

  const response = await octokit.request(
    "GET /installation/repositories",
    {
      per_page: 100,
    }
  );

  return response.data.repositories.map((repo) => ({
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    description: repo.description,
    url: repo.html_url,
    cloneUrl: repo.clone_url,
    private: repo.private,
    branch: repo.default_branch,
    language: repo.language,
  }));
}
