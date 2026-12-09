/** Offline evidence checks. This evaluates operator evidence; it never grants approval. */
export function evaluateRelease({
  candidate,
  artifact,
  dataset,
  local,
  external = {},
}) {
  const commit = candidate?.sourceCommit;
  const digest = artifact?.archiveSha256;
  const bound = (record) =>
    record?.artifactSha256 === digest &&
    record?.sourceSha256 === candidate?.sourceSha256 &&
    /^[a-f0-9]{64}$/.test(digest ?? "");
  const https = (url) => {
    try {
      return new URL(url).protocol === "https:";
    } catch {
      return false;
    }
  };
  const checks = [
    "format",
    "lint",
    "typecheck",
    "contracts",
    "core",
    "api",
    "build",
    "legacyBrowser",
    "secureBrowser",
    "prototype",
    "data",
    "dependencyAudit",
  ];
  const gates = {
    artifactIntegrity:
      artifact?.valid === true &&
      artifact.version === candidate?.productVersion &&
      artifact.sourceSha256 === candidate?.sourceSha256,
    localVerification:
      bound(local) && checks.every((k) => local?.checks?.[k] === true),
    publicDataRights: dataset?.publicRedistributionApproved === true,
    publishedVerifiedCatalog:
      dataset?.status === "Published" &&
      dataset?.catalogComponents > 0 &&
      dataset?.coreConfigurationVerified === true &&
      candidate?.dataset?.sha256 === dataset?.sha256 &&
      /^[a-f0-9]{64}$/.test(dataset?.sha256 ?? ""),
    productionDatasetAcceptance:
      bound(external.datasetAcceptance) &&
      external.datasetAcceptance?.accepted === true &&
      external.datasetAcceptance?.datasetSha256 === dataset?.sha256,
    productionRuntimeAcceptance:
      bound(external.runtime) && external.runtime?.accepted === true,
    productAcceptance:
      bound(external.product) && external.product?.accepted === true,
    dependencySupportReviewed:
      bound(external.dependencySupport) &&
      external.dependencySupport?.accepted === true,
    remoteCiPassed:
      /^[a-f0-9]{40}$/.test(commit ?? "") &&
      external.remoteCi?.status === "passed" &&
      external.remoteCi?.commit === commit &&
      external.remoteCi?.sourceSha256 === candidate?.sourceSha256 &&
      https(external.remoteCi?.url),
    httpsStagingAccepted:
      bound(external.staging) &&
      external.staging?.accepted === true &&
      https(external.staging?.url),
    deployedSecurityAcceptance:
      bound(external.security) && external.security?.accepted === true,
    deployedRecoveryAcceptance:
      bound(external.recovery) && external.recovery?.accepted === true,
    authenticationProviderReviewed:
      external.authenticationProviderReviewed === true,
    secretManagementReviewed: external.secretManagementReviewed === true,
    privacyAndRetentionReviewed: external.privacyAndRetentionReviewed === true,
    termsAndNoticesReviewed: external.termsAndNoticesReviewed === true,
    monitoringAccepted:
      bound(external.monitoring) && external.monitoring?.accepted === true,
    operatorCostAndDeploymentApproved:
      bound(external.operator) && external.operator?.approved === true,
  };
  return {
    releaseStatus: "Release Candidate",
    status: Object.values(gates).every(Boolean)
      ? "Ready for operator-approved deployment"
      : "Blocked",
    gates,
    blocked: Object.keys(gates).filter((k) => !gates[k]),
  };
}
