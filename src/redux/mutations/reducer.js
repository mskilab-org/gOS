import actions from "./actions";

const initState = {
  loading: false,
  loadingPercentage: null,
  filename: "mutations.json",
  data: {
    settings: {},
    intervals: [],
    connections: [],
    intervalBins: {},
    frameConnections: [],
  },
  error: null,
  missing: false,
  // The case has mutations, but nothing on screen has asked for them yet.
  pending: false,
  size: null,
};

export default function appReducer(state = initState, action) {
  switch (action.type) {
    case actions.FETCH_MUTATIONS_DATA_REQUEST:
      return {
        ...state,
        loadingPercentage: 0,
        error: null,
        data: {
          settings: {},
          intervals: [],
          connections: [],
          intervalBins: {},
          frameConnections: [],
        },
        loading: true,
        missing: false,
        pending: false,
        size: null,
      };
    case actions.FETCH_MUTATIONS_DATA_AVAILABLE:
      return {
        ...state,
        pending: true,
        filename: action.filename,
        size: action.size,
      };
    case actions.LOAD_MUTATIONS_DATA:
      return { ...state, pending: false };
    case actions.FETCH_MUTATIONS_DATA_REQUEST_LOADING:
      return {
        ...state,
        loadingPercentage: action.loadingPercentage,
        loading: true,
        missing: false,
      };
    case actions.FETCH_MUTATIONS_DATA_SUCCESS:
      return {
        ...state,
        loadingPercentage: 100,
        data: action.data,
        loading: false,
        missing: false,
      };
    case actions.FETCH_MUTATIONS_DATA_MISSING:
      return {
        ...state,
        loadingPercentage: null,
        data: {
          settings: {},
          intervals: [],
          connections: [],
          intervalBins: {},
          frameConnections: [],
        },
        loading: false,
        error: null,
        missing: true,
      };
    case actions.FETCH_MUTATIONS_DATA_FAILED:
      return {
        ...state,
        loadingPercentage: null,
        data: {
          settings: {},
          intervals: [],
          connections: [],
          intervalBins: {},
          frameConnections: [],
        },
        error: action.error,
        loading: false,
        missing: false,
      };
    default:
      return state;
  }
}
