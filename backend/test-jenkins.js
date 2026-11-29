import dotenv from "dotenv";

dotenv.config();

const {
    JENKINS_URL,
    JENKINS_USERNAME,
    JENKINS_API_TOKEN,
    JENKINS_JOB_NAME
} = process.env;

async function testJenkins() {
    try {
        console.log("Connecting to Jenkins...");

        if (
            !JENKINS_URL ||
            !JENKINS_USERNAME ||
            !JENKINS_API_TOKEN ||
            !JENKINS_JOB_NAME
        ) {
            throw new Error("Missing Jenkins configuration in .env");
        }

        const auth = Buffer.from(
            `${JENKINS_USERNAME}:${JENKINS_API_TOKEN}`
        ).toString("base64");

        const baseUrl = JENKINS_URL.replace(/\/+$/, "");

        const response = await fetch(
            `${baseUrl}/job/${encodeURIComponent(JENKINS_JOB_NAME)}/api/json`,
            {
                headers: {
                    Authorization: `Basic ${auth}`,
                    Accept: "application/json"
                },
                redirect: "error",
                signal: AbortSignal.timeout(15000)
            }
        );

        if (!response.ok) {
            throw new Error(`Jenkins API Error: ${response.status}`);
        }

        const job = await response.json();

        console.log("================================");
        console.log("Jenkins Connected Successfully");
        console.log("API Token: Valid");
        console.log("Pipeline:", job.name);
        console.log("Buildable:", job.buildable);
        console.log("Last Build:", job.lastBuild?.number ?? "None");
        console.log(
            "Last Successful Build:",
            job.lastSuccessfulBuild?.number ?? "None"
        );
        console.log("================================");

    } catch (error) {
        console.error("Jenkins Connection Failed");
        console.error(error.message);
        process.exitCode = 1;
    }
}

testJenkins();