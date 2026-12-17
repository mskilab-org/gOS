/** @jest-environment node */

import { runSaga } from "redux-saga";
import axios from "axios";
import actions from "./actions";
import { fetchData } from "./saga";

const state = {
  Settings: { dataset: { dataPath: "data/" } },
  CaseReport: { id: "P1" },
};
const run = async (files) => {
  jest.spyOn(axios, "get").mockImplementation((url) => {
    const file = files[url];
    return file?.data ? Promise.resolve(file) : Promise.reject(file);
  });
  const dispatched = [];
  await runSaga(
    { dispatch: (action) => dispatched.push(action), getState: () => state },
    fetchData
  ).toPromise();
  return dispatched;
};
const main = { data: { tumor_type: "BRCA", rows: [{ name: "ESR1" }] } };
const refused = (status) => ({ response: { status } });

describe("expression loading", () => {
  afterEach(() => jest.restoreAllMocks());

  it("adds the genes altered in this case to the common list", async () => {
    const extra = { data: { tumor_type: "BRCA", rows: [{ name: "CRKL" }] } };
    expect(
      await run({
        "data/P1/expression.json": main,
        "data/P1/expression_events.json": extra,
      })
    ).toEqual([
      {
        type: actions.FETCH_EXPRESSION_SUCCESS,
        tumorType: "BRCA",
        rows: [{ name: "ESR1" }, { name: "CRKL" }],
      },
    ]);
  });

  it("keeps the common list when the altered genes are locked", async () => {
    const [action] = await run({
      "data/P1/expression.json": main,
      "data/P1/expression_events.json": refused(403),
    });
    expect(action.rows).toEqual([{ name: "ESR1" }]);
  });

  it("reports a case without expression as missing, not as an error", async () => {
    expect(
      await run({
        "data/P1/expression.json": refused(404),
        "data/P1/expression_events.json": refused(404),
      })
    ).toEqual([{ type: actions.FETCH_EXPRESSION_MISSING }]);
  });

  it("reports a server failure", async () => {
    const [action] = await run({
      "data/P1/expression.json": refused(500),
      "data/P1/expression_events.json": refused(404),
    });
    expect(action.type).toBe(actions.FETCH_EXPRESSION_FAILED);
  });
});
