import { all, takeLatest, put, call, select, take } from "redux-saga/effects";
import axios from "axios";
import { dataToGenome } from "../../helpers/utility";
import { createProgressChannel } from "../../helpers/progressChannel";
import actions from "./actions";
import { getCurrentState } from "./selectors";
import { getCancelToken } from "../../helpers/cancelToken";
import {
  isMissingDataError,
  isMissingDataResponse,
} from "../../helpers/dataAvailability";

const getFilePath = ({ Mutations, Settings, CaseReport }) =>
  `${Settings.dataset.dataPath}${CaseReport.id}/${Mutations.filename}`;

// These files can be large, so opening a case only checks that one exists; it
// is loaded when the track is first shown.
function* checkAvailability() {
  const filePath = getFilePath(yield select(getCurrentState));
  try {
    const availabilityResponse = yield call(axios.head, filePath);
    if (isMissingDataResponse(availabilityResponse)) {
      yield put({ type: actions.FETCH_MUTATIONS_DATA_MISSING });
      return;
    }
    yield put({
      type: actions.FETCH_MUTATIONS_DATA_AVAILABLE,
      size:
        Number(availabilityResponse.headers?.["x-amz-meta-uncompressed-size"]) ||
        null,
    });
  } catch (error) {
    if (isMissingDataError(error)) {
      yield put({
        type: actions.FETCH_MUTATIONS_DATA_MISSING,
      });
    } else if (!axios.isCancel(error)) {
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

  // Set up the channel configuration
  const channelConfig = {
    url: getFilePath(currentState),
    size: currentState.Mutations.size,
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
          data: dataToGenome(result.response.data, chromoBins),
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
