/** @jest-environment node */

import axios from "axios";
import { getAlignmentSource } from "./index";
import { GDC_TOKEN_STORAGE_KEY } from "./GdcSliceAlignmentSource";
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
    const store = new Map();
    global.window = {
      sessionStorage: {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, value),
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
    expect(resolved.trackOptions.tumor).toEqual({
      url: `http://proxy/htsget/reads/${TUMOR_ID}`,
      indexURL: undefined,
      sourceType: "htsget",
      format: "bam",
      visibilityWindow: 5000,
    });
  });

  it("sends the visitor's session token when one has been stored", async () => {
    window.sessionStorage.setItem(GDC_TOKEN_STORAGE_KEY, "tok");
    axios.get.mockResolvedValue({
      status: 200,
      headers: { "content-type": "application/json" },
      data: { tumor: { gdcFileId: TUMOR_ID } },
    });
    const resolved = await getAlignmentSource(dataset).resolve({ dataset, id: "c1" });
    expect(resolved.trackOptions.tumor.headers).toEqual({ "X-Auth-Token": "tok" });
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
