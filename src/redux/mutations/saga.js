import { all, takeLatest, put, call, select, take } from "redux-saga/effects";
import axios from "axios";
import { tableFromIPC } from "apache-arrow";
import { dataToGenome } from "../../helpers/utility";
import MutationsTable from "../../helpers/mutationsTable";
import { createProgressChannel } from "../../helpers/progressChannel";
import actions from "./actions";
import { getCurrentState } from "./selectors";
import { getCancelToken } from "../../helpers/cancelToken";
import {
  isMissingDataError,
  isMissingDataResponse,
} from "../../helpers/dataAvailability";

const ARROW_FILENAME = "mutations.arrow";
const FILENAMES = [ARROW_FILENAME, "mutations.json"];

const getFilePath = ({ Settings, CaseReport }, filename) =>
  `${Settings.dataset.dataPath}${CaseReport.id}/${filename}`;

// The first of the supported files the case has, or null.
function* findFile(state) {
  for (const filename of FILENAMES) {
    try {
      const response = yield call(axios.head, getFilePath(state, filename));
      if (!isMissingDataResponse(response)) return { filename, response };
    } catch (error) {
      if (!isMissingDataError(error)) throw error;
    }
  }
  return null;
}

const parseGenome = (filename, data, chromoBins) =>
  filename === ARROW_FILENAME
    ? { intervals: new MutationsTable(tableFromIPC(data), chromoBins) }
    : dataToGenome(data, chromoBins);

// These files can be large, so opening a case only checks that one exists; it
// is loaded when the track is first shown.
function* checkAvailability() {
  try {
    const file = yield* findFile(yield select(getCurrentState));
    if (!file) {
      yield put({ type: actions.FETCH_MUTATIONS_DATA_MISSING });
      return;
    }
    yield put({
      type: actions.FETCH_MUTATIONS_DATA_AVAILABLE,
      filename: file.filename,
      size:
        Number(file.response.headers?.["x-amz-meta-uncompressed-size"]) || null,
    });
  } catch (error) {
    if (!axios.isCancel(error)) {
      yield put({
        type: actions.FETCH_MUTATIONS_DATA_FAILED,
        error,
      });
    }
  }
}

function* loadData() {
  const currentState = yield select(getCurrentState);
  const { chromoBins } = currentState.Settings;
  const { filename, size } = currentState.Mutations;

  // Set up the channel configuration
  const channelConfig = {
    url: getFilePath(currentState, filename),
    size,
    responseType: filename === ARROW_FILENAME ? "arraybuffer" : "json",
    cancelToken: getCancelToken(),
  };

  // Create the progress channel
  const progressChannel = yield call(createProgressChannel, channelConfig);

  try {
    while (true) {
      const result = yield take(progressChannel);
      if (result.response) {
        // The request completed successfully
        yield put({
          type: actions.FETCH_MUTATIONS_DATA_SUCCESS,
          data: parseGenome(filename, result.response.data, chromoBins),
        });
      } else if (result.error) {
        // The request failed
        console.error(result.error);
        yield put({
          type: actions.FETCH_MUTATIONS_DATA_FAILED,
          error: result.error,
        });
      } else {
        // Intermediate progress updates
        yield put({
          type: actions.FETCH_MUTATIONS_DATA_REQUEST_LOADING,
          loadingPercentage: result,
        });
      }
    }
  } catch (error) {
    console.log(error);
    if (axios.isCancel(error)) {
      console.log(`fetch ${channelConfig.url} request canceled`, error.message);
    } else {
      yield put({
        type: actions.FETCH_MUTATIONS_DATA_FAILED,
        error,
      });
    }
  } finally {
    progressChannel.close();
  }
}

// One task for both steps, so opening another case stops a running download.
function* fetchData(action) {
  yield* action.type === actions.LOAD_MUTATIONS_DATA
    ? loadData()
    : checkAvailability();
}

function* actionWatcher() {
  yield takeLatest(
    [actions.FETCH_MUTATIONS_DATA_REQUEST, actions.LOAD_MUTATIONS_DATA],
    fetchData
  );
}

export default function* rootSaga() {
  yield all([actionWatcher()]);
}
