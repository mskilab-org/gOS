/** @jest-environment node */
/* eslint-disable import/first */
import React from "react";

jest.mock("react-redux", () => ({ connect: () => Component => Component }));
jest.mock("react-i18next", () => ({ withTranslation: () => Component => Component }));
jest.mock("react-router-dom", () => ({ withRouter: Component => Component }));
jest.mock("react-scroll-to", () => ({ ScrollToHOC: Component => Component }));
jest.mock("antd", () => {
  const React = require("react");
  class Card extends React.Component {}
  Card.Meta = "Meta";
  class Form extends React.Component {}
  Form.Item = "Item";
  class Space extends React.Component {}
  Space.Compact = "Compact";
  class Select extends React.Component {}
  Select.Option = "Option";
  return {
    Card, Form, Space, Select, Typography: { Text: "Text", Paragraph: "Paragraph" },
    Row: "Row", Col: "Col", Statistic: "Statistic", Avatar: "Avatar", Button: "Button",
    Empty: "Empty", Pagination: "Pagination", Cascader: "Cascader", Flex: "Flex",
    Divider: "Divider", DatePicker: { RangePicker: "RangePicker" }, InputNumber: "InputNumber",
    Slider: "Slider", Collapse: "Collapse", Tag: "Tag", Tabs: "Tabs", Checkbox: "Checkbox",
    Tooltip: "Tooltip", message: { warning: jest.fn() },
  };
});
jest.mock("@ant-design/icons", () => ({ LoadingOutlined: "LoadingOutlined", MailOutlined: "MailOutlined" }));
jest.mock("d3", () => ({ groups: () => [] }));
jest.mock("../../helpers/utility", () => ({ snakeCaseToHumanReadable: text => text, orderListViewFilters: [] }));
jest.mock("../../helpers/field", () => class Field {});
jest.mock("../../helpers/filters", () => ({ generateCascaderOptions: () => [] }));
jest.mock("../../helpers/userAuth", () => ({
  getCurrentUserId: () => "alice",
  userAuthRepository: { emitter: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("react-container-dimensions", () => "ContainerDimensions");
jest.mock("../../components/interpretationsAvatar", () => "InterpretationsAvatar");
jest.mock("../../components/histogramPlot", () => "HistogramPlot");
jest.mock("../../components/parallelCoordinatesPanel", () => "ParallelCoordinatesPanel");
jest.mock("../../components/savedQueryButton", () => "SavedQueryButton");
jest.mock("../../components/savedQueryEditModal", () => "SavedQueryEditModal");
jest.mock("./aggregationsPanel", () => "AggregationsPanel");
jest.mock("./cohortsPanel", () => "CohortsPanel");
jest.mock("./index.style", () => "Wrapper");
jest.mock("../../pages/landingPage/index.style", () => "LandingWrapper");

import { ListView } from "./index";
import { LandingPage } from "../../pages/landingPage";
import { CaseReportCard } from "../../components/caseReportCard";
import { getCaseReviewStorageKey, saveCaseReviewStatus } from "../../helpers/caseReviewStatus";

const findCards = node => {
  if (Array.isArray(node)) return node.flatMap(findCards);
  if (!React.isValidElement(node)) return [];
  if (node.type === CaseReportCard) return [node];
  return [...findCards(node.props.children), ...(node.props.items || []).flatMap(item => findCards(item.children))];
};
const records = ["dataset-a", "dataset-b"].map(datasetId => ({
  datasetId, caseReportId: "case-directory", pair: "display-pair", id: "row-id",
}));
let landing;
const getCards = () => {
  const list = new ListView({
    t: key => key, records, filters: [], searchFilters: {}, totalRecords: 2,
    dataset: { isAllDatasets: true, fields: [] }, datasets: [],
    handleCardClick: landing.handleCardClick,
  });
  return findCards(list.render());
};
beforeEach(() => {
  const items = new Map();
  global.window = {
    localStorage: { getItem: key => items.get(key) ?? null, setItem: jest.fn((key, value) => items.set(key, value)) },
    open: jest.fn(() => null),
  };
  global.document = { location: "https://gos.test/app?scope=all" };
  landing = new LandingPage({ openCaseReport: jest.fn(), browseScope: { kind: "all" } });
});
afterEach(() => { delete global.window; delete global.document; });

it("wires each dashboard card to its own source identity and restores only that case's status", () => {
  const cards = getCards();
  expect(cards).toHaveLength(2);
  const storageKey = getCaseReviewStorageKey({ ...records[1], userId: "alice" });
  saveCaseReviewStatus(storageKey, "signedOut", true);
  saveCaseReviewStatus(storageKey, "viewed", true);
  const first = new CaseReportCard({ ...cards[0].props, t: key => key });
  const second = new CaseReportCard({ ...cards[1].props, t: key => key });
  expect(first.state.status).toEqual({ viewed: false, signedOut: false });
  expect(second.state.status).toEqual({ viewed: true, signedOut: true });
  expect(second.render().props.className).toContain("case-report-card-viewed");
  expect(cards[1].props.record).toBe(records[1]);
});

it("retains normal source-case navigation without marking a click as an actual visit", () => {
  const cards = getCards();
  cards[1].props.onClick({ stopPropagation: jest.fn() });
  expect(landing.props.openCaseReport).toHaveBeenCalledWith("dataset-b", "case-directory");
  expect(window.localStorage.setItem).not.toHaveBeenCalled();
});

it.each(["ctrlKey", "metaKey"])("retains %s new-tab URLs without marking blocked or pending opens viewed", modifier => {
  const cards = getCards();
  cards[1].props.onClick({ [modifier]: true, stopPropagation: jest.fn() });
  expect(landing.props.openCaseReport).not.toHaveBeenCalled();
  const [url, target, features] = window.open.mock.calls[0];
  expect(new URL(url).searchParams.get("dataset")).toBe("dataset-b");
  expect(new URL(url).searchParams.get("report")).toBe("case-directory");
  expect(new URL(url).searchParams.get("scope")).toBe("all");
  expect(target).toBe("_blank");
  expect(features).toBe("noopener,noreferrer");
  expect(window.localStorage.setItem).not.toHaveBeenCalled();
});
