import { all, takeLatest, put, call, select } from "redux-saga/effects";
import axios from "axios";
import actions from "./actions";
import { getCurrentState } from "./selectors";
import { getCancelToken } from "../../helpers/cancelToken";
import {
  isMissingDataError,
  isMissingDataResponse,
} from "../../helpers/dataAvailability";

// The main file lists the same genes for every case. The events file adds the
// genes altered in this case and may be absent, or locked along with the events.
const FILES = ["expression.json", "expression_events.json"];

export function* fetchFile(url) {
  try {
    const response = yield call(axios.get, url, {
      cancelToken: getCancelToken(),
    });
    return isMissingDataResponse(response) ? null : response.data;
  } catch (error) {
    if (isMissingDataError(error)) return null;
    throw error;
  }
}

export function* fetchData() {
  const { Settings, CaseReport } = yield select(getCurrentState);
  const folder = `${Settings.dataset.dataPath}${CaseReport.id}/`;
  try {
    const files = yield all(
      FILES.map((name) => call(fetchFile, `${folder}${name}`))
    );
    const found = files.filter(Boolean);
    if (!found.length) {
      yield put({ type: actions.FETCH_EXPRESSION_MISSING });
      return;
    }
    yield put({
      type: actions.FETCH_EXPRESSION_SUCCESS,
      tumorType: found[0].tumor_type,
      rows: found.flatMap((file) => file.rows || []),
    });
  } catch (error) {
    if (axios.isCancel(error)) return;
    yield put({ type: actions.FETCH_EXPRESSION_FAILED, error });
  }
}

function* actionWatcher() {
  yield takeLatest(actions.FETCH_EXPRESSION_REQUEST, fetchData);
}
export default function* rootSaga() {
  yield all([actionWatcher()]);
}
