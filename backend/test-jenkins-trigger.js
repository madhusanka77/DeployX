import dotenv from "dotenv";
import { setTimeout as sleep } from "node:timers/promises";

dotenv.config();

const {
    JENKINS_URL,
    JENKINS_USERNAME,
    JENKINS_API_TOKEN,
    JENKINS_JOB_NAME
} = process.env;

async function triggerJenkins() {
    if (
        !JENKINS_URL ||
        !JENKINS_USERNAME ||
        !JENKINS_API_TOKEN ||
        !JENKINS_JOB_NAME
    ) {
        throw new Error("Missing Jenkins configuration");
    }

    const base = JENKINS_URL.replace(/\/+$/, "");

    const auth = Buffer.from(
        `${JENKINS_USERNAME}:${JENKINS_API_TOKEN}`
    ).toString("base64");

    const headers = {
        Authorization: `Basic ${auth}`,
        Accept: "application/json"
    };

    const jobUrl =
        `${base}/job/${encodeURIComponent(JENKINS_JOB_NAME)}`;

    async function request(url, method = "GET") {
        const response = await fetch(url, {
            method,
            headers,
            redirect: "error",
            signal: AbortSignal.timeout(15000)
        });

        if (!response.ok) {
            throw new Error(`Jenkins API Error: ${response.status}`);
        }

        return response;
    }

    console.log("Triggering Jenkins pipeline...");

    const response = await request(
        `${jobUrl}/build`,
        "POST"
    );

    const location = response.headers.get("location");

    const match = location?.match(
        /\/queue\/item\/(\d+)\/?$/
    );

    if (!match) {
        throw new Error("Jenkins queue ID not found");
    }

    const queueId = match[1];

    console.log("Pipeline queued successfully");
    console.log("Queue ID:", queueId);

    const deadline = Date.now() + 600000;
    let buildNumber;

    while (Date.now() < deadline) {
        const queueResponse = await request(
            `${base}/queue/item/${queueId}/api/json`
        );

        const queue = await queueResponse.json();

        if (queue.cancelled) {
            throw new Error("Jenkins job cancelled");
        }

        if (queue.executable?.number) {
            buildNumber = queue.executable.number;
            break;
        }

        await sleep(2000);
    }

    if (!buildNumber) {
        throw new Error("Build queue timeout");
    }

    console.log("Build Number:", buildNumber);

    while (Date.now() < deadline) {
        const buildResponse = await request(
            `${jobUrl}/${buildNumber}/api/json`
        );

        const build = await buildResponse.json();

        if (!build.building && build.result) {
            console.log("==========================");
            console.log("Build Result:", build.result);
            console.log("Build URL:", `${jobUrl}/${buildNumber}/`);
            console.log("==========================");

            if (build.result !== "SUCCESS") {
                process.exitCode = 1;
            }

            return;
        }

        console.log("Jenkins build running...");
        await sleep(2000);
    }

    throw new Error("Build monitoring timeout");
}

triggerJenkins().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});