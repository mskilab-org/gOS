/**
 * Access to a dataset's controlled files.
 *
 * A dataset opts in through its datasets.json entry:
 *   "controlledAccess": { "sessionEndpoint": "/gdc-slice/session" }
 * The endpoint checks the visitor's GDC token and sets cookies that unlock the
 * locked files for a while. Until then the site answers 403 for them, and the
 * files below are read from their open versions instead.
 */

import axios from "axios";
import {
  clearGdcToken,
  getGdcToken,
  setGdcToken,
} from "../alignmentSources/GdcSliceAlignmentSource";

const UNLOCKED_UNTIL_KEY = "gos.controlledUntil";
// The cookies last 12 hours; renew a little before they run out.
const SESSION_MS = 11.5 * 60 * 60 * 1000;
const OPEN_VERSIONS = /(^|\/)(datafiles|metadata|filtered\.events)\.json$/;

export const getOpenVersionUrl = (url) =>
  OPEN_VERSIONS.test(url || "") ? url.replace(/\.json$/, ".open.json") : null;

// Retries a locked file as its open version, when it has one.
export function installOpenVersionFallback(client = axios) {
  return client.interceptors.response.use(undefined, (error) => {
    const openUrl = getOpenVersionUrl(error?.config?.url);
    if (error?.response?.status === 403 && openUrl) {
      return client.request({ ...error.config, url: openUrl });
    }
    return Promise.reject(error);
  });
}

export const isControlled = (dataset) =>
  !!dataset?.controlledAccess?.sessionEndpoint;

export const isUnlocked = () =>
  !!getGdcToken() &&
  Number(window.localStorage.getItem(UNLOCKED_UNTIL_KEY)) > Date.now();

// Rejects with error.refused = true when GDC turns the token down.
export async function unlock(dataset, token = getGdcToken()) {
  try {
    await axios.get(dataset.controlledAccess.sessionEndpoint, {
      headers: { "X-Auth-Token": token },
    });
  } catch (err) {
    const error = new Error("Controlled data could not be unlocked");
    error.refused = [401, 403].includes(err?.response?.status);
    throw error;
  }
  setGdcToken(token);
  window.localStorage.setItem(UNLOCKED_UNTIL_KEY, `${Date.now() + SESSION_MS}`);
}

// Forgets the token and has the site drop its cookies.
export async function lock(dataset) {
  clearGdcToken();
  window.localStorage.removeItem(UNLOCKED_UNTIL_KEY);
  await axios.get(`${dataset.controlledAccess.sessionEndpoint}/end`);
}
