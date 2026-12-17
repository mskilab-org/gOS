/** @jest-environment node */
/* eslint-disable import/first */

import React from "react";

jest.mock("react-redux", () => ({
  connect: () => (Component) => Component,
}));
jest.mock("react-i18next", () => ({
  withTranslation: () => (Component) => Component,
}));
jest.mock("react-router-dom", () => ({
  withRouter: (Component) => Component,
}));
jest.mock("antd", () => ({
  Skeleton: "Skeleton",
  Affix: "Affix",
  Tabs: "Tabs",
}));
jest.mock("../../components/headerPanel", () => "HeaderPanel");
jest.mock("../../tabs/summaryTab", () => "SummaryTab");
jest.mock("../../tabs/filteredEventsTab", () => "FilteredEventsTab");
jest.mock("../../tabs/tracksTab", () => "TracksTab");
jest.mock("../../tabs/populationTab", () => "PopulationTab");
jest.mock("../../tabs/sageQcTab", () => "SageQcTab");
jest.mock("../../tabs/binQCTab", () => "BinQCTab");
jest.mock("../../tabs/signaturesTab", () => "SignaturesTab");
jest.mock("../../tabs/expressionTab", () => "ExpressionTab");
jest.mock("./index.style", () => "Wrapper");
jest.mock("../../helpers/field", () => class Field {});
jest.mock("../../helpers/userAuth", () => ({
  getCurrentUserId: jest.fn(() => "alice"),
  userAuthRepository: { emitter: { on: jest.fn(), off: jest.fn() } },
}));

import { DetailView } from "./index";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import { getCaseReviewStorageKey, readCaseReviewStatus, saveCaseReviewStatus } from "../../helpers/caseReviewStatus";

const availability = (overrides = {}) => ({
  0: true,
  1: true,
  2: true,
  3: true,
  4: true,
  5: true,
  6: true,
  ...overrides,
});

const props = (overrides = {}) => ({
  t: (key) => key,
  loading: false,
  error: null,
  metadata: { pair: "PAIR-1", datasetId: "dataset-a", caseReportId: "case-1" },
  datasetId: "dataset-a",
  report: "case-1",
  pair: "PAIR-1",
  tab: "1",
  tabAvailability: availability(),
  canReturnToResults: true,
  updateTab: jest.fn(),
  updateCaseReport: jest.fn(),
  ...overrides,
});

const findElement = (node, type) => {
  if (Array.isArray(node)) {
    return node.map((child) => findElement(child, type)).find(Boolean);
  }
  if (!React.isValidElement(node)) return null;
  if (node.type === type) return node;
  return findElement(node.props.children, type);
};

describe("DetailView disabled tabs", () => {
  it("routes a disabled active tab to the first enabled tab", () => {
    const componentProps = props({
      tab: "2",
      tabAvailability: availability({ 0: false, 1: true, 2: false }),
    });
    const detailView = new DetailView(componentProps);

    detailView.redirectDisabledTab();

    expect(componentProps.updateTab).toHaveBeenCalledWith("1");
  });

  it("does not reroute an enabled active tab", () => {
    const componentProps = props();
    const detailView = new DetailView(componentProps);

    detailView.redirectDisabledTab();

    expect(componentProps.updateTab).not.toHaveBeenCalled();
  });

  it("marks unavailable Ant Tabs items disabled", () => {
    const detailView = new DetailView(
      props({ tabAvailability: availability({ 2: false, 5: false }) })
    );
    const tabs = findElement(detailView.render(), "Tabs");

    expect(tabs.props.items.find(({ key }) => key === "2").disabled).toBe(true);
    expect(tabs.props.items.find(({ key }) => key === "5").disabled).toBe(true);
    expect(tabs.props.items.find(({ key }) => key === "1").disabled).toBe(false);
  });
});

describe("DetailView viewed cases", () => {
  const key = (datasetId = "dataset-a", caseReportId = "case-1", userId = "alice") =>
    getCaseReviewStorageKey({ datasetId, caseReportId, userId });

  beforeEach(() => {
    jest.clearAllMocks();
    getCurrentUserId.mockReturnValue("alice");
    const items = new Map();
    global.window = { localStorage: {
      getItem: jest.fn(key => items.get(key) ?? null),
      setItem: jest.fn((key, value) => items.set(key, value)),
    } };
  });
  afterEach(() => { delete global.window; });

  it("marks a loaded direct entry viewed using its source identity, not the displayed pair", () => {
    const detailView = new DetailView(props());
    detailView.componentDidMount();
    expect(readCaseReviewStatus(key())).toEqual({ viewed: true, signedOut: false });
    expect(readCaseReviewStatus(key("dataset-a", "PAIR-1")).viewed).toBe(false);
    expect(readCaseReviewStatus(key("dataset-b")).viewed).toBe(false);
    expect(detailView.render()).not.toBeNull();
  });

  it("waits for the actual loaded case instead of marking pending, failed or stale selections", () => {
    for (const overrides of [
      { loading: true }, { error: new Error("failed") }, { pair: null },
      { metadata: {} }, { report: null }, { report: "case-2" },
      { datasetId: "dataset-b" }, { datasetId: null },
    ]) {
      const detailView = new DetailView(props(overrides));
      detailView.componentDidMount();
      detailView.componentWillUnmount();
    }
    expect(window.localStorage.setItem).not.toHaveBeenCalled();

    const detailView = new DetailView(props({ loading: true }));
    detailView.componentDidMount();
    const previous = detailView.props;
    detailView.props = props();
    detailView.componentDidUpdate(previous);
    expect(readCaseReviewStatus(key()).viewed).toBe(true);
  });

  it("tracks case and dataset switching within detail and never marks stale metadata", () => {
    const detailView = new DetailView(props());
    detailView.componentDidMount();
    const previous = detailView.props;
    detailView.props = { ...previous, report: "case-2" };
    detailView.componentDidUpdate(previous);
    expect(readCaseReviewStatus(key("dataset-a", "case-2")).viewed).toBe(false);
    const pending = detailView.props;
    detailView.props = { ...pending, metadata: { ...pending.metadata, caseReportId: "case-2" } };
    detailView.componentDidUpdate(pending);
    expect(readCaseReviewStatus(key("dataset-a", "case-2")).viewed).toBe(true);

    const loaded = detailView.props;
    detailView.props = { ...loaded, datasetId: "dataset-b" };
    detailView.componentDidUpdate(loaded);
    expect(readCaseReviewStatus(key("dataset-b", "case-2")).viewed).toBe(false);
    const switching = detailView.props;
    detailView.props = { ...switching, metadata: { ...switching.metadata, datasetId: "dataset-b" } };
    detailView.componentDidUpdate(switching);
    expect(readCaseReviewStatus(key("dataset-b", "case-2")).viewed).toBe(true);
    expect(readCaseReviewStatus(key("dataset-b", "case-1")).viewed).toBe(false);
  });

  it("preserves signed out across actual entry, repeat renders and a detail reload", () => {
    saveCaseReviewStatus(key(), "signedOut", true);
    const detailView = new DetailView(props());
    detailView.componentDidMount();
    expect(readCaseReviewStatus(key())).toEqual({ viewed: true, signedOut: true });
    window.localStorage.setItem.mockClear();
    detailView.componentDidUpdate(detailView.props);
    detailView.componentWillUnmount();
    new DetailView(props()).componentDidMount();
    expect(window.localStorage.setItem).not.toHaveBeenCalled();
    expect(readCaseReviewStatus(key())).toEqual({ viewed: true, signedOut: true });
    expect(userAuthRepository.emitter.off).toHaveBeenCalledWith("userChanged", detailView.markCaseViewed);
  });

  it("respects a dashboard unread action during an open visit and marks a new visit viewed", () => {
    const detailView = new DetailView(props());
    detailView.componentDidMount();
    saveCaseReviewStatus(key(), "viewed", false);
    detailView.componentDidUpdate(detailView.props);
    expect(readCaseReviewStatus(key()).viewed).toBe(false);
    detailView.componentWillUnmount();
    new DetailView(props()).componentDidMount();
    expect(readCaseReviewStatus(key()).viewed).toBe(true);
  });

  it("uses the current local user when they change during a visit", () => {
    const detailView = new DetailView(props());
    detailView.componentDidMount();
    const onUserChanged = userAuthRepository.emitter.on.mock.calls[0][1];
    getCurrentUserId.mockReturnValue("bob");
    onUserChanged({ userId: "bob" });
    expect(readCaseReviewStatus(key("dataset-a", "case-1", "bob")).viewed).toBe(true);
    getCurrentUserId.mockReturnValue(null);
    onUserChanged(null);
    expect(readCaseReviewStatus(key("dataset-a", "case-1", null)).viewed).toBe(true);
  });

  it("does not break case entry when local persistence is unavailable", () => {
    window.localStorage.setItem.mockImplementation(() => { throw new Error("full"); });
    const detailView = new DetailView(props());
    expect(() => detailView.componentDidMount()).not.toThrow();
    expect(detailView.render()).not.toBeNull();
  });
});
