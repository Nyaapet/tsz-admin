import {
  ApiDeploymentBusyError,
  DEPLOYMENT_BUSY_EXIT,
  deployedApiSha,
  deployedApiSpec,
  verifyApiContract
} from "./api-contract.mjs";

// Production still resolves the API from the live server, independently of the
// pinned target used by ordinary CI. stdout remains only the checked API SHA.
export async function checkDeployedApiContract() {
  const sha = deployedApiSha();
  await verifyApiContract({ sha, spec: deployedApiSpec(sha) });
  return sha;
}

if (import.meta.main) {
  if (process.argv.length !== 2)
    throw new Error(
      "deployed API verification does not accept a target override"
    );
  try {
    console.log(await checkDeployedApiContract());
  } catch (error) {
    if (!(error instanceof ApiDeploymentBusyError)) throw error;
    console.error(`[api-contract] ${error.message}`);
    process.exitCode = DEPLOYMENT_BUSY_EXIT;
  }
}
