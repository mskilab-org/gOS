/** @jest-environment node */
/* eslint-disable import/first */
import React from "react";
import fs from "fs";
import path from "path";

jest.mock("../../helpers/field", () => class Field {});
jest.mock("react-i18next", () => ({ withTranslation: () => Component => Component }));
jest.mock("antd", () => ({ Button: "Button", Card: "Card", Checkbox: "Checkbox", Space: "Space", Tooltip: "Tooltip", Typography: { Text: "Text" }, message: { warning: jest.fn() } }));
jest.mock("../../helpers/userAuth", () => ({
  getCurrentUserId: jest.fn(() => "alice"),
  userAuthRepository: { emitter: { on: jest.fn(), off: jest.fn() } },
}));

import { message } from "antd";
import { CaseReportCard } from "./index";
import CaseSignedOutLabel from "../caseSignedOutLabel";
import { getCurrentUserId, userAuthRepository } from "../../helpers/userAuth";
import { getCaseReviewStorageKey, readCaseReviewStatus, saveCaseReviewStatus } from "../../helpers/caseReviewStatus";
import translations from "../../translations/en/common.json";

const record = { datasetId: "dataset-a", caseReportId: "case-1", pair: "display-name", id: "row-id" };
const key = (source = record, userId = "alice") => getCaseReviewStorageKey({ ...source, userId });
const createCard = (overrides = {}) => {
  const card = new CaseReportCard({
    record,
    className: "case-report-card",
    title: "Case title",
    children: <span>Case details</span>,
    onClick: jest.fn(),
    t: name => name.split(".").reduce((value, part) => value[part], translations),
    ...overrides,
  });
  card.setState = update => {
    card.state = { ...card.state, ...(typeof update === "function" ? update(card.state) : update) };
  };
  return card;
};
const tooltip = card => card.render().props.title.props.children[0];
const control = card => tooltip(card).props.children;
const checkbox = card => control(card).props.children;
const toggle = (card, checked) => {
  const event = { target: { checked }, stopPropagation: jest.fn() };
  checkbox(card).props.onChange(event);
  expect(event.stopPropagation).toHaveBeenCalled();
};

beforeEach(() => {
  jest.clearAllMocks();
  getCurrentUserId.mockReturnValue("alice");
  const items = new Map();
  global.window = {
    localStorage: {
      getItem: jest.fn(key => items.get(key) ?? null),
      setItem: jest.fn((key, value) => items.set(key, value)),
    },
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  };
});
afterEach(() => { delete global.window; });

it("puts an unlabeled checkbox before the case title, with an accessible name and custom tooltip", () => {
  const card = createCard();
  card.componentDidMount();
  expect(tooltip(card).type).toBe("Tooltip");
  expect(tooltip(card).props.title).toBe("Sign out");
  expect(checkbox(card).props["aria-label"]).toBe("Sign out");
  expect(checkbox(card).props.children).toBeUndefined();
  expect(checkbox(card).props.checked).toBe(false);
  expect(card.render().props.className).toBe("case-report-card");
  expect(window.localStorage.setItem).not.toHaveBeenCalled();
  expect(card.render().props.title.props.children[1]).toBe("Case title");
  expect(card.render().props.children).toEqual(card.props.children);
});

it("hides sign-out for a dataset that disables it and keeps the title and viewed state", () => {
  saveCaseReviewStatus(key(), "signedOut", true);
  saveCaseReviewStatus(key(), "viewed", true);
  const card = createCard({ signOutEnabled: false });
  const heading = card.render().props.title.props.children;
  expect(heading).toEqual([null, "Case title"]);
  expect(card.render().props.className).toContain("case-report-card-viewed");
  expect(card.render().props).not.toHaveProperty("signOutEnabled");

  const label = datasets => new CaseSignedOutLabel({ record, datasets, children: "signed out" }).render();
  expect(label([{ id: "dataset-a", signOutEnabled: false }])).toBeNull();
  expect(label([{ id: "dataset-b", signOutEnabled: false }, { id: "dataset-a" }])).not.toBeNull();
  expect(label(undefined)).not.toBeNull();
});

it("toggles on and off independently of viewed status and persists across remount/reload", () => {
  const card = createCard();
  toggle(card, true);
  expect(checkbox(card).props.checked).toBe(true);
  expect(card.render().props.className).toBe("case-report-card");
  expect(readCaseReviewStatus(key())).toEqual({ viewed: false, signedOut: true });

  const reloaded = createCard();
  expect(checkbox(reloaded).props.checked).toBe(true);
  saveCaseReviewStatus(key(), "viewed", true);
  toggle(reloaded, false);
  expect(checkbox(reloaded).props.checked).toBe(false);
  expect(reloaded.render().props.className).toContain("case-report-card-viewed");
  expect(readCaseReviewStatus(key())).toEqual({ viewed: true, signedOut: false });
  expect(checkbox(createCard()).props.checked).toBe(false);
  expect(createCard().render().props.className).toContain("case-report-card-viewed");
  expect(card.props.onClick).not.toHaveBeenCalled();
  expect(reloaded.props.onClick).not.toHaveBeenCalled();
});

it("offers Mark as unread after the header extras only on viewed cards and preserves sign-out", () => {
  const extra = <span>Badge</span>;
  const card = createCard({ extra });
  expect(card.render().props.extra).toBe(extra);
  saveCaseReviewStatus(key(), "viewed", true);
  toggle(card, true);
  const [badge, tooltip] = card.render().props.extra.props.children;
  expect(badge).toBe(extra);
  expect(tooltip.props.title).toBe("Mark as unread");
  const button = tooltip.props.children;
  expect(button.props["aria-label"]).toBe("Mark as unread");
  const event = { stopPropagation: jest.fn() };
  button.props.onClick(event);
  expect(event.stopPropagation).toHaveBeenCalled();
  expect(card.props.onClick).not.toHaveBeenCalled();
  expect(card.render().props.extra).toBe(extra);
  expect(card.render().props.className).not.toContain("case-report-card-viewed");
  expect(createCard().state.status).toEqual({ viewed: false, signedOut: true });
});

it("keeps a viewed card marked viewed when the unread action cannot be saved", () => {
  saveCaseReviewStatus(key(), "viewed", true);
  const card = createCard();
  window.localStorage.setItem.mockImplementation(() => { throw new Error("full"); });
  card.handleMarkUnread({ stopPropagation: jest.fn() });
  expect(message.warning).toHaveBeenCalled();
  expect(card.state.status.viewed).toBe(true);
});

it("keeps the dropdown label in sync with the checkbox for its user and source case only", () => {
  const card = createCard();
  const label = new CaseSignedOutLabel({ record, children: "signed out" });
  label.forceUpdate = jest.fn();
  label.componentDidMount();
  try {
    saveCaseReviewStatus(key(), "viewed", true);
    toggle(createCard({ record: { ...record, datasetId: "other" } }), true);
    expect(label.forceUpdate).not.toHaveBeenCalled();
    expect(label.render()).toBeNull();
    toggle(card, true);
    expect(label.forceUpdate).toHaveBeenCalledTimes(1);
    expect(label.render().props.children).toBe("signed out");
    getCurrentUserId.mockReturnValue("bob");
    const userChanged = userAuthRepository.emitter.on.mock.calls[0][1];
    userChanged();
    expect(label.forceUpdate).toHaveBeenCalledTimes(2);
    expect(label.render()).toBeNull();
    getCurrentUserId.mockReturnValue("alice");
    toggle(card, false);
    expect(label.forceUpdate).toHaveBeenCalledTimes(3);
    expect(label.render()).toBeNull();
  } finally {
    label.componentWillUnmount();
  }
  toggle(card, true);
  expect(label.forceUpdate).toHaveBeenCalledTimes(3);
  expect(window.removeEventListener).toHaveBeenCalledWith("storage", label.refresh);
});

it("stops checkbox/label clicks, modifier clicks and keyboard events but keeps card navigation", () => {
  const card = createCard();
  for (const modifiers of [{}, { ctrlKey: true }, { metaKey: true }]) {
    const event = { ...modifiers, stopPropagation: jest.fn(), preventDefault: jest.fn() };
    control(card).props.onClick(event);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).not.toHaveBeenCalled();
  }
  const space = { key: " ", stopPropagation: jest.fn() };
  control(card).props.onKeyDown(space);
  expect(space.stopPropagation).toHaveBeenCalled();
  toggle(card, true);
  expect(card.props.onClick).not.toHaveBeenCalled();
  const cardClick = { metaKey: true };
  card.render().props.onClick(cardClick);
  expect(card.props.onClick).toHaveBeenCalledWith(cardClick);
});

it("isolates cases, source datasets and users even when displayed case IDs match", () => {
  const card = createCard();
  toggle(card, true);
  const otherDataset = { ...record, datasetId: "dataset-b" };
  card.props = { ...card.props, record: otherDataset };
  card.componentDidUpdate();
  expect(checkbox(card).props.checked).toBe(false);
  expect(createCard({ record: { ...record, caseReportId: "case-2" } }).state.status.signedOut).toBe(false);
  card.props = { ...card.props, record };
  card.componentDidUpdate();
  expect(checkbox(card).props.checked).toBe(true);

  card.componentDidMount();
  const userChanged = userAuthRepository.emitter.on.mock.calls[0][1];
  getCurrentUserId.mockReturnValue("bob");
  userChanged({ userId: "bob" });
  expect(checkbox(card).props.checked).toBe(false);
  getCurrentUserId.mockReturnValue(null);
  userChanged(null);
  expect(checkbox(card).props.checked).toBe(false);
  getCurrentUserId.mockReturnValue("alice");
  userChanged({ userId: "alice" });
  expect(checkbox(card).props.checked).toBe(true);
});

it("refreshes visits from a different tab, storage clearing and focus, and cleans up listeners", () => {
  const card = createCard();
  card.componentDidMount();
  expect(window.addEventListener).toHaveBeenCalledWith("storage", card.handleStorage);
  expect(window.addEventListener).toHaveBeenCalledWith("focus", card.restoreStatus);
  saveCaseReviewStatus(key(), "viewed", true);
  card.handleStorage({ key: key() });
  expect(card.render().props.className).toContain("case-report-card-viewed");
  window.localStorage.setItem(key(), "null");
  card.handleStorage({ key: null });
  expect(card.render().props.className).toBe("case-report-card");
  saveCaseReviewStatus(key(), "signedOut", true);
  card.restoreStatus();
  expect(checkbox(card).props.checked).toBe(true);
  card.componentWillUnmount();
  expect(userAuthRepository.emitter.off).toHaveBeenCalledWith("userChanged", card.restoreStatus);
  expect(window.removeEventListener).toHaveBeenCalledWith("storage", card.handleStorage);
  expect(window.removeEventListener).toHaveBeenCalledWith("focus", card.restoreStatus);
});

it("disables invalid identities, refuses stale user writes, and warns if persistence fails", () => {
  const invalid = createCard({ record: { pair: "display-only" } });
  expect(checkbox(invalid).props.disabled).toBe(true);
  toggle(invalid, true);
  expect(window.localStorage.setItem).not.toHaveBeenCalled();
  const card = createCard();
  getCurrentUserId.mockReturnValue("bob");
  toggle(card, true);
  expect(window.localStorage.setItem).not.toHaveBeenCalled();
  card.restoreStatus();
  window.localStorage.setItem.mockImplementation(() => { throw new Error("full"); });
  expect(() => toggle(card, true)).not.toThrow();
  expect(checkbox(card).props.checked).toBe(false);
  expect(message.warning).toHaveBeenCalledWith("Case status could not be saved in this browser.");
  expect(card.props.onClick).not.toHaveBeenCalled();
});

it("uses a separate viewed surface color without dimming the card controls", () => {
  const styles = fs.readFileSync(path.join(__dirname, "../../containers/listView/index.style.js"), "utf8");
  const viewedRules = Array.from(styles.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    .filter(rule => rule[1].includes("case-report-card-viewed"));
  expect(viewedRules.length).toBeGreaterThan(0);
  expect(viewedRules.some(rule => rule[2].includes("background: #e1e4e8"))).toBe(true);
  for (const [, selector, declarations] of viewedRules) {
    expect(declarations).toContain("color: #595959");
    expect(declarations).not.toContain("opacity");
    expect(selector).not.toContain(".ant-checkbox");
    expect(selector).not.toContain(".ant-btn-link");
  }
});
