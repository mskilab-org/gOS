/** @jest-environment node */

import axios from "axios";
import { getAlignmentSource } from "./index";
import {
  GDC_TOKEN_STORAGE_KEY,
  getGdcToken,
  isPlausibleGdcToken,
  setGdcToken,
  verifyGdcToken,
} from "./GdcSliceAlignmentSource";
import { repositoryFactory, registerRepository } from "../repositories";

jest.mock("axios");

const TUMOR_ID = "cb27f77e-6f6f-4b89-bd72-62a7379d21f5";
const dataset = {
  dataPath: "data/",
  reference: "hg38",
  alignmentSource: { type: "gdc-slice", endpoint: "http://proxy/" },
};

describe("alignment sources", () => {
  beforeEach(() => {
    axios.get.mockReset();
    const store = new Map();
    global.window = {
      localStorage: {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, value),
        removeItem: (key) => store.delete(key),
      },
    };
    axios.isCancel = () => false;
  });

  it("leaves datasets without an alignmentSource on the built-in behaviour", () => {
    expect(getAlignmentSource({ dataPath: "data/" })).toBeNull();
    expect(getAlignmentSource({ alignmentSource: { type: "nope" } })).toBeNull();
  });

  it("turns a case manifest into htsget tracks with a bounded window", async () => {
    axios.get.mockResolvedValue({
      status: 200,
      headers: { "content-type": "application/json" },
      data: { tumor: { gdcFileId: TUMOR_ID }, normal: { gdcFileId: "bad id" } },
    });
    const resolved = await getAlignmentSource(dataset).resolve({ dataset, id: "c1" });

    expect(axios.get.mock.calls[0][0]).toBe("data/c1/alignments.json");
    expect(resolved.present).toEqual({
      tumor: true,
      normal: false,
      tumorRna: false,
      normalRna: false,
    });
    expect(resolved.genome).toBe("hg38");
    expect(resolved.auth).toEqual({ type: "gdc-token", required: true, present: false });
    expect(resolved.trackOptions.tumor).toEqual({
      url: `http://proxy/htsget/reads/${TUMOR_ID}`,
      indexURL: undefined,
      sourceType: "htsget",
      format: "bam",
      visibilityWindow: 5000,
    });
  });

  it("sends the visitor's token when one has been stored", async () => {
    setGdcToken("tok");
    axios.get.mockResolvedValue({
      status: 200,
      headers: { "content-type": "application/json" },
      data: { tumor: { gdcFileId: TUMOR_ID } },
    });
    const resolved = await getAlignmentSource(dataset).resolve({ dataset, id: "c1" });
    expect(resolved.trackOptions.tumor.headers).toEqual({ "X-Auth-Token": "tok" });
    expect(resolved.auth.present).toBe(true);
  });
});

describe("GDC token helpers", () => {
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

  it("accepts token-shaped strings and rejects fragments or pasted prose", () => {
    expect(isPlausibleGdcToken("a".repeat(500))).toBe(true);
    expect(isPlausibleGdcToken("short")).toBe(false);
    expect(isPlausibleGdcToken("my token is " + "a".repeat(500))).toBe(false);
  });

  it("remembers a token between visits and drops it after 30 days", () => {
    const day = 24 * 60 * 60 * 1000;
    const now = jest.spyOn(Date, "now").mockReturnValue(0);
    setGdcToken("tok");
    now.mockReturnValue(29 * day);
    expect(getGdcToken()).toBe("tok");
    now.mockReturnValue(31 * day);
    expect(getGdcToken()).toBeNull();
    expect(window.localStorage.getItem(GDC_TOKEN_STORAGE_KEY)).toBeNull();
    now.mockRestore();
  });

  it("checks a token by fetching a header through the proxy", async () => {
    axios.get
      .mockResolvedValueOnce({
        data: { htsget: { urls: [{ url: "http://proxy/slice/x?header=1", headers: { "X-Auth-Token": "tok" } }] } },
      })
      .mockResolvedValueOnce({ data: new ArrayBuffer(8) });
    await expect(verifyGdcToken("http://proxy/htsget/reads/x", "tok")).resolves.toBeUndefined();
    expect(axios.get.mock.calls[0][0]).toBe("http://proxy/htsget/reads/x?class=header&format=BAM");
    expect(axios.get.mock.calls[1][0]).toBe("http://proxy/slice/x?header=1");
  });

  it("reports a refused token separately from an unreachable proxy", async () => {
    axios.get.mockRejectedValueOnce({ response: { status: 403 } });
    await expect(verifyGdcToken("u", "tok")).rejects.toMatchObject({ refused: true });
    axios.get.mockRejectedValueOnce(new Error("network"));
    await expect(verifyGdcToken("u", "tok")).rejects.toMatchObject({ refused: false });
  });

  it("does not require a token when the dataset says the proxy supplies one", async () => {
    axios.get.mockResolvedValue({ status: 200, headers: {}, data: {} });
    const local = {
      ...dataset,
      alignmentSource: { ...dataset.alignmentSource, tokenRequired: false },
    };
    const resolved = await getAlignmentSource(local).resolve({ dataset: local, id: "c1" });
    expect(resolved.auth.required).toBe(false);
  });
});

describe("repository registry", () => {
  it("lets a backend module plug itself in by name", () => {
    const repo = { name: "custom" };
    registerRepository("signed-api", (config) => ({ ...repo, config }));
    const active = repositoryFactory.getActiveRepository({
      dataset: { auditLoggingRepo: "signed-api" },
    });
    expect(active.name).toBe("custom");
    expect(
      repositoryFactory.getActiveRepository({ dataset: { auditLoggingRepo: "DynamoDB" } })
        .constructor.name
    ).toBe("DynamoDBRepository");
  });
});
