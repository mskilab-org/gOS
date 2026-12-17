/** @jest-environment node */

import axios from "axios";
import {
  getOpenVersionUrl,
  installOpenVersionFallback,
  isControlled,
  isUnlocked,
  lock,
  unlock,
} from "./index";
import { getGdcToken } from "../alignmentSources/GdcSliceAlignmentSource";

const dataset = { controlledAccess: { sessionEndpoint: "/gdc-slice/session" } };
const token = "t".repeat(120);

describe("controlled access", () => {
  beforeEach(() => {
    const store = new Map();
    global.window = {
      localStorage: {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, value),
        removeItem: (key) => store.delete(key),
      },
    };
  });
  afterAll(() => delete global.window);
  afterEach(() => jest.restoreAllMocks());

  it("names open versions only for the files that have one", () => {
    expect(getOpenVersionUrl("data/a/C1/filtered.events.json")).toBe(
      "data/a/C1/filtered.events.open.json"
    );
    expect(getOpenVersionUrl("data/a/datafiles.json")).toBe("data/a/datafiles.open.json");
    expect(getOpenVersionUrl("data/a/datafiles.open.json")).toBeNull();
    expect(getOpenVersionUrl("data/a/C1/complex.json")).toBeNull();
    expect(getOpenVersionUrl(undefined)).toBeNull();
  });

  it("reads the open version of a locked file, and nothing else", async () => {
    const asked = [];
    const client = axios.create({
      adapter: async (config) => {
        asked.push(config.url);
        if (config.url.endsWith(".open.json")) return { status: 200, data: [1], config };
        const status = config.url.includes("gone") ? 404 : 403;
        throw Object.assign(new Error(), { config, response: { status } });
      },
    });
    installOpenVersionFallback(client);
    expect((await client.get("d/metadata.json")).data).toEqual([1]);
    await expect(client.get("d/complex.json")).rejects.toMatchObject({ response: { status: 403 } });
    await expect(client.get("gone/metadata.json")).rejects.toMatchObject({ response: { status: 404 } });
    expect(asked).toEqual([
      "d/metadata.json", "d/metadata.open.json", "d/complex.json", "gone/metadata.json",
    ]);
  });

  it("keeps the token only once the site accepts it", async () => {
    const get = jest.spyOn(axios, "get").mockRejectedValueOnce({ response: { status: 403 } });
    await expect(unlock(dataset, token)).rejects.toMatchObject({ refused: true });
    expect(getGdcToken()).toBeNull();
    expect(isUnlocked()).toBe(false);

    get.mockResolvedValue({ status: 204 });
    await unlock(dataset, token);
    expect(get).toHaveBeenLastCalledWith("/gdc-slice/session", {
      headers: { "X-Auth-Token": token },
    });
    expect(isUnlocked()).toBe(true);

    await lock(dataset);
    expect(get).toHaveBeenLastCalledWith("/gdc-slice/session/end");
    expect(getGdcToken()).toBeNull();
    expect(isUnlocked()).toBe(false);
  });

  it("leaves datasets without the setting alone", () => {
    expect(isControlled({})).toBe(false);
    expect(isControlled(dataset)).toBe(true);
  });
});
