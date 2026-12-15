import React, { Component } from "react";
import { PropTypes } from "prop-types";
import axios from "axios";
import { withTranslation } from "react-i18next";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Progress,
  Segmented,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import { AiOutlineSearch } from "react-icons/ai";
import ClassIconRenderer from "../filteredEventsListPanel/columnRenderers/ClassIconRenderer";
import {
  buildCaseScope,
  buildCaseTumorTypes,
  distinctValues,
  getRecurrenceUrl,
  summariseRecurrence,
  tierKey,
  UNTIERED,
} from "./helpers";

const { Text } = Typography;
const LEVELS = ["variants", "genes"];
const ANNOTATION_CLASSES = ["pathogenic", "benign", "na"];
const NO_FLAGS = "__none__";
const compareText = (a, b) => `${a || ""}`.localeCompare(`${b || ""}`);

/**
 * Cohort recurrence view: events seen in several cases, ranked by how many.
 * It reads an optional recurrence.json from the dataset's data folder and
 * is independent of what produced the events or which annotations they carry.
 * Counts are taken over `records`, the cases currently selected by the caller,
 * so case filtering is left to the caller; columns sort and filter the events,
 * and clicking a row lists its cases.
 */
class RecurrencePanel extends Component {
  state = {
    loading: true,
    error: null,
    data: null,
    level: LEVELS[0],
    casesFor: null,
    caseQuery: "",
  };

  cancelSource = null;
  cache = {};

  componentDidMount() {
    this.fetchRecurrence();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.dataset?.id !== this.props.dataset?.id) {
      this.fetchRecurrence();
    }
  }

  componentWillUnmount() {
    this.cancelSource?.cancel();
  }

  fetchRecurrence() {
    const { dataset } = this.props;
    this.cancelSource?.cancel();
    this.cancelSource = axios.CancelToken.source();
    this.setState({ loading: true, error: null, data: null, casesFor: null });
    axios
      .get(getRecurrenceUrl(dataset), { cancelToken: this.cancelSource.token })
      .then((response) => this.setState({ loading: false, data: response.data || {} }))
      .catch((error) => {
        if (axios.isCancel(error)) return;
        this.setState({ loading: false, error });
      });
  }

  getCaseTumorTypes() {
    const { data } = this.state;
    const { records } = this.props;
    if (this.caseTumorTypesFor !== data || this.caseRecordsFor !== records) {
      this.caseTumorTypes = buildCaseTumorTypes(data?.cases, records);
      this.caseScope = buildCaseScope(data?.cases, records);
      this.caseRecordsById = new Map(
        (records || []).map((record) => [`${record.pair}`, record]),
      );
      this.caseTumorTypesFor = data;
      this.caseRecordsFor = records;
    }
    return this.caseTumorTypes;
  }

  getRows() {
    const { data, level } = this.state;
    const caseTumorTypes = this.getCaseTumorTypes();
    const { cache } = this;
    if (cache.level !== level || cache.data !== data || cache.caseTumorTypes !== caseTumorTypes) {
      this.cache = {
        level,
        data,
        caseTumorTypes,
        rows: summariseRecurrence(data?.[level], caseTumorTypes, {
          minCases: data?.min_cases || 2,
          caseScope: this.caseScope,
        }),
      };
    }
    return this.cache.rows;
  }

  getGeneSearchProps() {
    const { t } = this.props;
    return {
      filterDropdown: ({ setSelectedKeys, selectedKeys, confirm, clearFilters }) => (
        <div style={{ padding: 8 }} onKeyDown={(event) => event.stopPropagation()}>
          <Input
            allowClear
            autoFocus
            placeholder={t("components.recurrence-panel.search-gene")}
            value={selectedKeys[0]}
            onChange={(event) => {
              setSelectedKeys(event.target.value ? [event.target.value] : []);
              if (!event.target.value) {
                clearFilters();
                confirm({ closeDropdown: false });
              }
            }}
            onPressEnter={() => confirm()}
            style={{ width: 180 }}
          />
        </div>
      ),
      filterIcon: (filtered) => (
        <AiOutlineSearch style={{ color: filtered ? "#1677ff" : undefined }} />
      ),
      onFilter: (value, row) =>
        `${row.gene || ""}`.toUpperCase().includes(`${value}`.toUpperCase()),
    };
  }

  getColumns(rows) {
    const { t } = this.props;
    const { data, level } = this.state;
    const columns = [
      {
        title: t("components.recurrence-panel.gene"),
        dataIndex: "gene",
        key: "gene",
        width: 150,
        sorter: (a, b) => compareText(a.gene, b.gene),
        ...this.getGeneSearchProps(),
      },
    ];
    if (level === "variants") {
      columns.push({
        title: t("components.recurrence-panel.event"),
        key: "variant",
        sorter: (a, b) => compareText(a.variant, b.variant),
        render: (_, row) => (
          <Space direction="vertical" size={0}>
            <Text>{row.variant}</Text>
            {row.location && <Text type="secondary">{row.location}</Text>}
          </Space>
        ),
      });
    }
    columns.push(
      {
        title: t("components.recurrence-panel.type"),
        dataIndex: "type",
        key: "type",
        width: 140,
        sorter: (a, b) => compareText(a.type, b.type),
        filters: distinctValues(rows, (row) => row.type).map((value) => ({ text: value, value })),
        onFilter: (value, row) => row.type === value,
      },
      {
        title: t("components.recurrence-panel.tier"),
        dataIndex: "tier",
        key: "tier",
        width: 90,
        sorter: (a, b) => (a.tier ?? 99) - (b.tier ?? 99),
        filters: [
          ...distinctValues(rows, (row) => row.tier)
            .sort()
            .map((tier) => ({ text: `${tier}`, value: `${tier}` })),
          { text: t("components.recurrence-panel.untiered"), value: UNTIERED },
        ],
        onFilter: (value, row) => tierKey(row.tier) === value,
        render: (tier) => (tier === undefined || tier === null ? "–" : tier),
      },
    );
    if (level === "variants") {
      (data?.annotations || []).forEach((name) => {
        columns.push({
          title: name,
          key: `annotation-${name}`,
          width: 140,
          align: "center",
          sorter: (a, b) => (a.annotations?.[name]?.score ?? -1) - (b.annotations?.[name]?.score ?? -1),
          filters: ANNOTATION_CLASSES.map((value) => ({
            text: t(`components.recurrence-panel.classes.${value}`),
            value,
          })),
          onFilter: (value, row) => row.annotations?.[name]?.class === value,
          render: (_, row) => <ClassIconRenderer value={row.annotations?.[name]} />,
        });
      });
    }
    if (level === "variants" && rows.some((row) => typeof row.vaf === "number")) {
      columns.push({
        title: t("components.recurrence-panel.median-vaf"),
        key: "vaf",
        width: 120,
        align: "right",
        sorter: (a, b) => (a.vaf ?? -1) - (b.vaf ?? -1),
        render: (_, row) => (typeof row.vaf === "number" ? row.vaf.toFixed(2) : "–"),
      });
    }
    // Flags are optional warnings written by the pipeline (for example a variant that is common in
    // the population). They mark a row as a likely artefact; they never remove it.
    if (rows.some((row) => row.flags?.length)) {
      columns.push({
        title: t("components.recurrence-panel.flags"),
        key: "flags",
        width: 220,
        sorter: (a, b) => (a.flags?.length || 0) - (b.flags?.length || 0),
        filters: [
          { text: t("components.recurrence-panel.no-flags"), value: NO_FLAGS },
          ...[...new Set(rows.flatMap((row) => row.flags || []))]
            .sort()
            .map((value) => ({ text: value, value })),
        ],
        onFilter: (value, row) =>
          value === NO_FLAGS ? !row.flags?.length : (row.flags || []).includes(value),
        render: (_, row) => (
          <Space size={[4, 4]} wrap>
            {(row.flags || []).map((flag) => (
              <Tag
                key={flag}
                color="warning"
                title={
                  typeof row.gnomad_af === "number"
                    ? t("components.recurrence-panel.gnomad-af", { value: row.gnomad_af.toPrecision(2) })
                    : undefined
                }
              >
                {flag}
              </Tag>
            ))}
          </Space>
        ),
      });
    }
    columns.push(
      {
        title: t("components.recurrence-panel.cases"),
        key: "n",
        width: 230,
        defaultSortOrder: "descend",
        sorter: (a, b) => a.n - b.n,
        render: (_, row) => (
          <Space>
            <Text strong>{row.n}</Text>
            <Progress
              percent={Math.round(row.fraction * 1000) / 10}
              size="small"
              style={{ width: 130, marginBottom: 0 }}
            />
          </Space>
        ),
      },
      {
        title: t("components.recurrence-panel.tumor-types"),
        key: "tumorTypes",
        sorter: (a, b) => a.tumorTypes.length - b.tumorTypes.length,
        render: (_, row) => (
          <Space size={[4, 4]} wrap>
            {row.tumorTypes.slice(0, 5).map(([type, count]) => (
              <Tag key={type}>
                {type} {count}
              </Tag>
            ))}
            {row.tumorTypes.length > 5 && <Text type="secondary">+{row.tumorTypes.length - 5}</Text>}
          </Space>
        ),
      },
    );
    return columns;
  }

  renderCasesModal() {
    const { t, handleCardClick } = this.props;
    const { data, casesFor, caseQuery } = this.state;
    if (!casesFor) return null;
    const query = caseQuery.trim().toUpperCase();
    const cases = casesFor.cases
      .map((caseIndex) => ({
        id: data.cases[caseIndex],
        tumorType: this.caseTumorTypes[caseIndex],
        record: this.caseRecordsById?.get(`${data.cases[caseIndex]}`),
      }))
      .filter(
        (entry) =>
          !query || `${entry.id} ${entry.tumorType || ""}`.toUpperCase().includes(query),
      );
    const title = [casesFor.gene, casesFor.variant || casesFor.type].filter(Boolean).join(" · ");
    return (
      <Modal
        open
        footer={null}
        width={640}
        title={t("components.recurrence-panel.cases-title", { event: title, count: casesFor.n })}
        onCancel={() => this.setState({ casesFor: null })}
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          <Input
            allowClear
            prefix={<AiOutlineSearch />}
            placeholder={t("components.recurrence-panel.search-cases")}
            value={caseQuery}
            onChange={(event) => this.setState({ caseQuery: event.target.value })}
          />
          <Table
            size="small"
            rowKey="id"
            dataSource={cases}
            pagination={{ pageSize: 10, showSizeChanger: false }}
            columns={[
              {
                title: t("components.recurrence-panel.case"),
                dataIndex: "id",
                sorter: (a, b) => compareText(a.id, b.id),
                render: (id, entry) =>
                  entry.record && handleCardClick ? (
                    <Button
                      type="link"
                      size="small"
                      style={{ padding: 0 }}
                      onClick={(event) => handleCardClick(event, entry.record)}
                    >
                      {id}
                    </Button>
                  ) : (
                    id
                  ),
              },
              {
                title: t("components.recurrence-panel.tumor-type"),
                dataIndex: "tumorType",
                sorter: (a, b) => compareText(a.tumorType, b.tumorType),
                filters: distinctValues(cases, (entry) => entry.tumorType).map((value) => ({
                  text: value,
                  value,
                })),
                onFilter: (value, entry) => entry.tumorType === value,
              },
            ]}
          />
        </Space>
      </Modal>
    );
  }

  render() {
    const { t } = this.props;
    const { loading, error, data, level } = this.state;

    if (loading) {
      return (
        <Card>
          <Spin /> <Text type="secondary">{t("components.recurrence-panel.loading")}</Text>
        </Card>
      );
    }
    if (error || !data) {
      return <Alert type="warning" showIcon message={t("components.recurrence-panel.failed")} />;
    }

    const rows = this.getRows();
    return (
      <Card>
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Space size="middle" wrap>
            <Segmented
              value={level}
              onChange={(value) => this.setState({ level: value })}
              options={LEVELS.map((value) => ({
                value,
                label: t(`components.recurrence-panel.levels.${value}`),
              }))}
            />
          </Space>
          <Table
            key={level}
            size="small"
            rowKey="key"
            columns={this.getColumns(rows)}
            dataSource={rows}
            showSorterTooltip={false}
            onRow={(row) => ({
              style: { cursor: "pointer" },
              title: t("components.recurrence-panel.show-cases"),
              onClick: () => this.setState({ casesFor: row, caseQuery: "" }),
            })}
            pagination={{
              pageSize: 25,
              showSizeChanger: false,
              showTotal: (total) => t("components.recurrence-panel.total", { count: total }),
            }}
            locale={{ emptyText: <Empty description={t("components.recurrence-panel.empty")} /> }}
          />
        </Space>
        {this.renderCasesModal()}
      </Card>
    );
  }
}

RecurrencePanel.propTypes = {
  dataset: PropTypes.object.isRequired,
  records: PropTypes.array,
  handleCardClick: PropTypes.func,
};
RecurrencePanel.defaultProps = { records: [], handleCardClick: null };

export default withTranslation("common")(RecurrencePanel);
