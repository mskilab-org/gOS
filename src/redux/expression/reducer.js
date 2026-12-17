import actions from "./actions";

const initState = {
  loading: false,
  tumorType: null,
  rows: [],
  error: null,
  missing: false,
};

export default function appReducer(state = initState, action) {
  switch (action.type) {
    case actions.FETCH_EXPRESSION_REQUEST:
      return { ...initState, loading: true };
    case actions.FETCH_EXPRESSION_SUCCESS:
      return { ...initState, tumorType: action.tumorType, rows: action.rows };
    case actions.FETCH_EXPRESSION_FAILED:
      return { ...initState, error: action.error };
    case actions.FETCH_EXPRESSION_MISSING:
      return { ...initState, missing: true };
    default:
      return state;
  }
}
