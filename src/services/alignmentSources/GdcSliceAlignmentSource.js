/**
 * Alignment source that reads GDC-hosted BAMs through a slicing proxy.
 *
 * Nothing is hosted with the dataset except a small per-case manifest
 * (alignments.json) naming the GDC file id for each track:
 *   { "tumor": { "gdcFileId": "<uuid>" }, "normal": { "gdcFileId": "<uuid>" } }
 *
 * The proxy speaks htsget, which igv.js supports natively, and enforces the
 * region-size and download-size limits. The visibility window set here keeps
 * igv.js from asking for more than the proxy will serve.
 */

import axios from "axios";
import {
  isMissingDataError,
  isMissingDataResponse,
} from "../../helpers/dataAvailability";

export const GDC_TOKEN_STORAGE_KEY = "gos.gdcToken";
export const ALIGNMENT_ROLES = ["tumor", "normal", "tumorRna", "normalRna"];

// GDC tokens stop working 30 days after they are issued.
const TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_MANIFEST_FILENAME = "alignments.json";
const DEFAULT_VISIBILITY_WINDOW = 5000;
const GDC_FILE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// GDC tokens are long strings with no whitespace.
export function isPlausibleGdcToken(token) {
  return typeof token === "string" && /^[A-Za-z0-9._\-]{100,4000}$/.test(token);
}

export function getGdcToken() {
  try {
    const { token, savedAt } =
      JSON.parse(window.localStorage.getItem(GDC_TOKEN_STORAGE_KEY)) || {};
    if (!token) return null;
    if (Date.now() - savedAt < TOKEN_MAX_AGE_MS) return token;
    clearGdcToken();
    return null;
  } catch (err) {
    return null;
  }
}

export function setGdcToken(token) {
  window.localStorage.setItem(
    GDC_TOKEN_STORAGE_KEY,
    JSON.stringify({ token, savedAt: Date.now() })
  );
}

export function clearGdcToken() {
  window.localStorage.removeItem(GDC_TOKEN_STORAGE_KEY);
}

// Checks a token against GDC by fetching one file's header through the proxy.
// Resolves when GDC accepts it; rejects with error.refused = true when GDC
// turns the token down (expired, or no access to this file).
export async function verifyGdcToken(readsUrl, token) {
  try {
    const ticket = await axios.get(`${readsUrl}?class=header&format=BAM`, {
      headers: { "X-Auth-Token": token },
    });
    const target = ticket.data.htsget.urls[0];
    await axios.get(target.url, {
      headers: target.headers,
      responseType: "arraybuffer",
    });
  } catch (err) {
    const error = new Error("GDC token check failed");
    error.refused = [401, 403].includes(err?.response?.status);
    throw error;
  }
}

export class GdcSliceAlignmentSource {
  constructor(config = {}) {
    this.endpoint = String(config.endpoint || "").replace(/\/+$/, "");
    this.manifestFilename = config.manifestFilename || DEFAULT_MANIFEST_FILENAME;
    this.visibilityWindow = config.visibilityWindow || DEFAULT_VISIBILITY_WINDOW;
    // A local development proxy may supply its own token; everywhere else the
    // visitor must provide theirs.
    this.tokenRequired = config.tokenRequired !== false;
  }

  // The visitor's own GDC token, remembered in this browser only.
  getToken() {
    return getGdcToken();
  }

  async loadManifest({ dataset, id, cancelToken }) {
    try {
      const response = await axios.get(
        `${dataset.dataPath}${id}/${this.manifestFilename}`,
        { cancelToken }
      );
      if (isMissingDataResponse(response)) return {};
      return response.data && typeof response.data === "object"
        ? response.data
        : {};
    } catch (err) {
      if (axios.isCancel(err)) throw err;
      if (isMissingDataError(err)) return {};
      throw err;
    }
  }

  buildTrackOptions(fileId) {
    const token = this.getToken();
    return {
      url: `${this.endpoint}/htsget/reads/${fileId}`,
      indexURL: undefined,
      sourceType: "htsget",
      format: "bam",
      visibilityWindow: this.visibilityWindow,
      ...(token ? { headers: { "X-Auth-Token": token } } : {}),
    };
  }

  async resolve({ dataset, id, cancelToken }) {
    const manifest = await this.loadManifest({ dataset, id, cancelToken });
    const present = {};
    const trackOptions = {};
    ALIGNMENT_ROLES.forEach((role) => {
      const fileId = manifest[role]?.gdcFileId;
      present[role] = !!this.endpoint && GDC_FILE_ID.test(fileId || "");
      if (present[role]) {
        trackOptions[role] = this.buildTrackOptions(fileId);
      }
    });
    return {
      present,
      trackOptions,
      genome: dataset.reference || null,
      auth: {
        type: "gdc-token",
        required: this.tokenRequired,
        present: !!this.getToken(),
      },
    };
  }
}
