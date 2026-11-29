
import "dotenv/config";

async function testCloudflare() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new Error("Cloudflare credentials are missing in .env");
  }

  console.log("Connecting to Cloudflare...");

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects`,
    {
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15000),
    }
  );

  const data = await response.json();

  if (!response.ok || !data.success) {
    console.error("Cloudflare connection failed.");
    console.error("HTTP status:", response.status);
    console.error("Errors:", data.errors);
    process.exitCode = 1;
    return;
  }

  console.log("================================");
  console.log("Cloudflare Connected Successfully");
  console.log("API Token: Valid");
  console.log("Pages API: Accessible");
  console.log("Projects returned:", data.result.length);
  console.log("================================");

  console.table(
    data.result.map((project) => ({
      name: project.name,
      domain: project.subdomain,
    }))
  );
}

testCloudflare().catch((error) => {
  console.error("Error:", error.message);
  process.exitCode = 1;
});
