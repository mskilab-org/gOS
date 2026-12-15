import EventEmitter from "eventemitter3";
import { getSourceCaseIdentity, resolveSourceDataset } from "./browseScope";

// Native storage events reach other tabs, but not the tab that saved the checkbox.
export const caseReviewEvents = new EventEmitter();

// Local convenience state only; not a clinical sign-off or an interpretation.
const STORAGE_PREFIX = "gos.caseReviewStatus.v1:";
const emptyStatus = () => ({ viewed: false, signedOut: false });

// On unless the case's own dataset sets signOutEnabled: false.
export const isSignOutEnabled = (record, datasets) =>
  resolveSourceDataset(record, datasets)?.signOutEnabled !== false;

export function getCaseReviewStorageKey({ userId = null, ...record } = {}) {
  const identity = getSourceCaseIdentity(record);
  return identity
    ? STORAGE_PREFIX + JSON.stringify([userId, identity.datasetId, identity.caseReportId])
    : null;
}

function browserStorage(storage) {
  return storage ?? (typeof window === "undefined" ? null : window.localStorage);
}

export function readCaseReviewStatus(key, storage) {
  if (!key) return emptyStatus();
  try {
    const value = JSON.parse(browserStorage(storage)?.getItem(key) ?? "null");
    return {
      viewed: value?.viewed === true,
      signedOut: value?.signedOut === true,
    };
  } catch (_) {
    return emptyStatus();
  }
}

export function saveCaseReviewStatus(key, field, value, storage) {
  if (!key || !["viewed", "signedOut"].includes(field) || typeof value !== "boolean") {
    return false;
  }
  try {
    const target = browserStorage(storage);
    if (!target) return false;
    const status = readCaseReviewStatus(key, target);
    target.setItem(key, JSON.stringify({ ...status, [field]: value }));
  } catch (_) {
    return false;
  }
  if (field === "signedOut") caseReviewEvents.emit("signedOutChanged", key);
  return true;
}
