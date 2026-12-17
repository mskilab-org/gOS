/** @jest-environment node */

import axios from "axios";
import { END, eventChannel, runSaga, stdChannel } from "redux-saga";
import actions from "./actions";
import reducer from "./reducer";
import mutationsSaga from "./saga";
import { createProgressChannel } from "../../helpers/progressChannel";

jest.mock("../../helpers/utility", () => ({ dataToGenome: (data) => data }));
jest.mock("../../helpers/mutationsTable", () => class MutationsTable {});
jest.mock("../../helpers/progressChannel", () => ({ createProgressChannel: jest.fn() }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("mutations loading", () => {
  let state, channel, task, downloads;

  const dispatch = (action) => {
    state = { ...state, Mutations: reducer(state.Mutations, action) };
    channel.put(action);
  };

  beforeEach(() => {
    downloads = [];
    createProgressChannel.mockImplementation((config) =>
      eventChannel((emit) => {
        const download = { config, emit, stopped: false };
        downloads.push(download);
        return () => { download.stopped = true; };
      })
    );
    channel = stdChannel();
    state = {
      Settings: { dataset: { dataPath: "d/" }, chromoBins: {} },
      CaseReport: { id: "C1" },
      Mutations: reducer(undefined, {}),
    };
    task = runSaga({ channel, dispatch, getState: () => state }, mutationsSaga);
  });

  afterEach(() => {
    task.cancel();
    jest.restoreAllMocks();
  });

  it("downloads only once the track asks, and stops when another case opens", async () => {
    jest.spyOn(axios, "head").mockImplementation(async (url) => {
      if (url.endsWith(".arrow")) throw { response: { status: 404 } };
      return { headers: { "x-amz-meta-uncompressed-size": "2000" } };
    });
    dispatch(actions.fetchMutationsData());
    await settle();
    expect(state.Mutations).toMatchObject({ pending: true, missing: false, size: 2000 });
    expect(downloads).toHaveLength(0);

    dispatch(actions.loadMutationsData());
    expect(state.Mutations.pending).toBe(false);
    expect(downloads[0].config).toMatchObject({ url: "d/C1/mutations.json", size: 2000 });
    downloads[0].emit(40);
    expect(state.Mutations).toMatchObject({ loading: true, loadingPercentage: 40 });

    state = { ...state, CaseReport: { id: "C2" } };
    dispatch(actions.fetchMutationsData());
    expect(downloads[0].stopped).toBe(true);
    await settle();
    dispatch(actions.loadMutationsData());
    downloads[1].emit({ response: { data: "genome" } });
    downloads[1].emit(END);
    expect(state.Mutations).toMatchObject({ data: "genome", loading: false, pending: false });
  });

  it("prefers the Arrow file and asks for it as binary", async () => {
    const head = jest.spyOn(axios, "head").mockResolvedValue({ headers: {} });
    dispatch(actions.fetchMutationsData());
    await settle();
    dispatch(actions.loadMutationsData());
    expect(head).toHaveBeenCalledTimes(1);
    expect(downloads[0].config).toMatchObject({
      url: "d/C1/mutations.arrow",
      responseType: "arraybuffer",
    });
  });

  it("never asks for a file that is locked or absent", async () => {
    jest.spyOn(axios, "head").mockRejectedValue({ response: { status: 403 } });
    dispatch(actions.fetchMutationsData());
    await settle();
    expect(state.Mutations).toMatchObject({ missing: true, pending: false, loading: false });
  });
});
