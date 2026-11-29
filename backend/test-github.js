
import {
  getInstallations,
  getRepositories,
} from "./github.js";

async function testGitHub() {
  try {
    console.log("Connecting to GitHub...");

    const installations = await getInstallations();

    console.log("GitHub App Connected Successfully");
    console.log("Installations:", installations.length);

    if (installations.length === 0) {
      console.log("No installations found.");
      return;
    }

    for (const installation of installations) {
      console.log("\nAccount:", installation.account.login);
      console.log("Installation ID:", installation.id);

      const repositories = await getRepositories(
        installation.id
      );

      console.log("\nAvailable Repositories:");

      console.table(
        repositories.map((repo) => ({
          name: repo.name,
          branch: repo.branch,
          language: repo.language,
          private: repo.private,
        }))
      );
    }
  } catch (error) {
    console.error("GitHub connection failed:");
    console.error(error.message);
  }
}

testGitHub();
