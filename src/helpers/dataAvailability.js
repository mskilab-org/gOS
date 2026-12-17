export function isMissingDataError(error) {
  // This site answers 403 for controlled-access files until they are unlocked.
  return [403, 404].includes(error?.response?.status);
}

export function isMissingDataResponse(response) {
  const contentType = response?.headers?.["content-type"];
  return typeof contentType === "string" && contentType.includes("text/html");
}
