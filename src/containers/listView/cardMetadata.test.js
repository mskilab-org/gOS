/** @jest-environment node */
/* eslint-disable import/first */
import React from "react";

jest.mock("react-redux", () => ({ connect: () => (Component) => Component }));
jest.mock("react-i18next", () => ({
  withTranslation: () => (Component) => Component,
}));
jest.mock("react-router-dom", () => ({ withRouter: (Component) => Component }));
jest.mock("react-scroll-to", () => ({ ScrollToHOC: (Component) => Component }));
jest.mock("antd", () => {
  const mk = (name) => Object.assign(() => null, { displayName: name });
  const Card = mk("Card");
  Card.Meta = mk("Card.Meta");
  const Typography = { Text: mk("Text"), Paragraph: mk("Paragraph") };
  return {
    Row: mk("Row"),
    Col: mk("Col"),
    Card,
    Statistic: mk("Statistic"),
    Avatar: mk("Avatar"),
    Space: Object.assign(mk("Space"), { Compact: mk("Space.Compact") }),
    Select: Object.assign(mk("Select"), { Option: mk("Select.Option") }),
    Form: Object.assign(mk("Form"), { Item: mk("Form.Item") }),
    Button: mk("Button"),
    Empty: mk("Empty"),
    Pagination: mk("Pagination"),
    Typography,
    Cascader: Object.assign(mk("Cascader"), { SHOW_CHILD: "SHOW_CHILD" }),
    Flex: mk("Flex"),
    Divider: mk("Divider"),
    DatePicker: Object.assign(mk("DatePicker"), {
      RangePicker: mk("RangePicker"),
    }),
    InputNumber: mk("InputNumber"),
    Slider: mk("Slider"),
    Collapse: mk("Collapse"),
    Tag: mk("Tag"),
    Tabs: mk("Tabs"),
    Tooltip: mk("Tooltip"),
    Checkbox: mk("Checkbox"),
    message: { error: jest.fn(), success: jest.fn() },
  };
});
jest.mock("@ant-design/icons", () => ({
  LoadingOutlined: "LoadingOutlined",
  MailOutlined: "MailOutlined",
}));
jest.mock("d3", () => ({ format: () => (v) => `${v}`, groups: () => [] }));
jest.mock("../../helpers/utility", () => ({
  snakeCaseToHumanReadable: (text) => text,
  orderListViewFilters: [],
}));
jest.mock("../../helpers/field", () => class Field {});
jest.mock("../../helpers/filters", () => ({
  generateCascaderOptions: () => [],
}));
jest.mock("../../helpers/userAuth", () => ({
  getCurrentUserId: () => "reviewer",
  userAuthRepository: { emitter: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("react-container-dimensions", () => "ContainerDimensions");
jest.mock("../../components/interpretationsAvatar", () => "InterpretationsAvatar");
jest.mock("../../components/histogramPlot", () => "HistogramPlot");
jest.mock(
  "../../components/parallelCoordinatesPanel",
  () => "ParallelCoordinatesPanel",
);
jest.mock("../../components/savedQueryButton", () => "SavedQueryButton");
jest.mock("../../components/savedQueryEditModal", () => "SavedQueryEditModal");
jest.mock("./aggregationsPanel", () => "AggregationsPanel");
jest.mock("./cohortsPanel", () => "CohortsPanel");
jest.mock("./index.style", () => "Wrapper");

import { ListView } from "./index";
import CaseReportCard from "../../components/caseReportCard";

const findElements = (node, predicate) => {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) {
    return node.flatMap((child) => findElements(child, predicate));
  }
  const matches = predicate(node) ? [node] : [];
  return [
    ...matches,
    ...(node.props?.items || []).flatMap((item) =>
      findElements(item.children, predicate),
    ),
    ...findElements(node.props?.children, predicate),
    ...findElements(node.props?.title, predicate),
    ...findElements(node.props?.description, predicate),
  ];
};

const extractText = (node) => {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object") return extractText(node.props?.children);
  return "";
};

const renderCards = ({ records, dataset, datasets }) => {
  const view = new ListView({
    t: (key) => key,
    dataset,
    datasets: datasets || [dataset],
    records,
    filters: [],
    totalRecords: records.length,
    searchFilters: {},
    datafiles: records,
    favoriteSearches: [],
    handleCardClick: jest.fn(),
    onSearchChanged: jest.fn(),
  });
  return findElements(view.render(), (node) => node.type === CaseReportCard);
};

describe("ListView frontpage card tagline", () => {
  it("concatenates tumor_type and disease and shows specimen_date when displayStyle is longitudinal", () => {
    const dataset = {
      id: "ds-1",
      displayStyle: "longitudinal",
      fields: [
        { id: "disease" },
        { id: "tumor_type" },
        { id: "specimen_date" },
        { id: "primary_site" },
      ],
    };
    const [card] = renderCards({
      dataset,
      records: [
        {
          datasetId: "ds-1",
          caseReportId: "CASE-1",
          pair: "CASE-1",
          tumor_type: "CHOL",
          disease: "Adenocarcinoma",
          specimen_date: "2025-02-06",
          primary_site: "Biliary tract",
        },
      ],
    });

    const meta = findElements(
      card,
      (node) => node.type?.displayName === "Card.Meta",
    )[0];
    const taglineNode = findElements(
      meta.props.title,
      (node) => node.props?.className === "case-report-tagline",
    )[0];
    const specimenDateNode = findElements(
      meta.props.title,
      (node) => node.props?.className === "case-report-specimen-date",
    )[0];

    expect(card.props.className).toContain("case-report-card-longitudinal");
    expect(extractText(taglineNode)).toBe("CHOL — Adenocarcinoma");
    expect(extractText(specimenDateNode)).toBe("2025-02-06");
  });

  it("keeps stock prerelease disease-only card layout when displayStyle is default or omitted", () => {
    const dataset = {
      id: "ds-default",
      fields: [
        { id: "disease" },
        { id: "tumor_type" },
        { id: "specimen_date" },
      ],
    };
    const [card] = renderCards({
      dataset,
      records: [
        {
          datasetId: "ds-default",
          caseReportId: "CASE-DEFAULT",
          pair: "CASE-DEFAULT",
          tumor_type: "CHOL",
          disease: "Adenocarcinoma",
          specimen_date: "2025-02-06",
        },
      ],
    });

    const meta = findElements(
      card,
      (node) => node.type?.displayName === "Card.Meta",
    )[0];
    expect(card.props.className).toBe("case-report-card");
    expect(
      findElements(
        meta.props.title,
        (node) => node.props?.className === "case-report-tagline",
      ),
    ).toHaveLength(0);
    expect(
      findElements(
        meta.props.title,
        (node) => node.props?.className === "case-report-specimen-date",
      ),
    ).toHaveLength(0);
    expect(
      extractText(
        findElements(
          meta.props.title,
          (node) => node.props?.className === "case-report-disease",
        )[0],
      ),
    ).toBe("Adenocarcinoma");
  });

  it("handles tumor_type-only, disease-only, and identical values without duplication", () => {
    const tumorOnlyDataset = { id: "pcc", displayStyle: "longitudinal", fields: [{ id: "tumor_type" }] };
    const [pccCard] = renderCards({
      dataset: tumorOnlyDataset,
      records: [
        {
          datasetId: "pcc",
          caseReportId: "ORD-1",
          pair: "ORD-1",
          tumor_type: "Relapsed AML",
        },
      ],
    });
    const pccMeta = findElements(
      pccCard,
      (node) => node.type?.displayName === "Card.Meta",
    )[0];
    expect(
      extractText(
        findElements(
          pccMeta.props.title,
          (node) => node.props?.className === "case-report-tagline",
        )[0],
      ),
    ).toBe("Relapsed AML");

    const bothDataset = {
      id: "dup",
      displayStyle: "longitudinal",
      fields: [{ id: "disease" }, { id: "tumor_type" }],
    };
    const [dupCard, diseaseOnlyCard] = renderCards({
      dataset: bothDataset,
      records: [
        {
          datasetId: "dup",
          caseReportId: "DUP-1",
          pair: "DUP-1",
          tumor_type: "Lung adenocarcinoma",
          disease: "lung adenocarcinoma",
        },
        {
          datasetId: "dup",
          caseReportId: "DIS-1",
          pair: "DIS-1",
          disease: "Glioblastoma",
        },
      ],
    });
    const dupMeta = findElements(
      dupCard,
      (node) => node.type?.displayName === "Card.Meta",
    )[0];
    expect(
      extractText(
        findElements(
          dupMeta.props.title,
          (node) => node.props?.className === "case-report-tagline",
        )[0],
      ),
    ).toBe("Lung adenocarcinoma");

    const disMeta = findElements(
      diseaseOnlyCard,
      (node) => node.type?.displayName === "Card.Meta",
    )[0];
    expect(
      extractText(
        findElements(
          disMeta.props.title,
          (node) => node.props?.className === "case-report-tagline",
        )[0],
      ),
    ).toBe("Glioblastoma");
  });

  it("resolves per-card displayStyle in All accessible datasets scope", () => {
    const fields = [
      { id: "disease" },
      { id: "tumor_type" },
      { id: "specimen_date" },
    ];
    const datasets = [
      { id: "long-ds", displayStyle: "longitudinal", fields },
      { id: "def-ds", fields },
    ];
    const [longCard, defCard] = renderCards({
      dataset: { id: "__all__", isAllDatasets: true, fields },
      datasets,
      records: [
        {
          datasetId: "long-ds",
          caseReportId: "C-1",
          pair: "C-1",
          tumor_type: "CHOL",
          disease: "Adenocarcinoma",
          specimen_date: "2025-02-06",
        },
        {
          datasetId: "def-ds",
          caseReportId: "C-2",
          pair: "C-2",
          tumor_type: "CHOL",
          disease: "Adenocarcinoma",
          specimen_date: "2025-02-06",
        },
      ],
    });

    expect(longCard.props.className).toContain("case-report-card-longitudinal");
    expect(defCard.props.className).toBe("case-report-card");
  });
});
