import React, { Component } from "react";
import { PropTypes } from "prop-types";
import { withTranslation } from "react-i18next";
import { Card, Input, Table, Typography } from "antd";
import { AiOutlineSearch } from "react-icons/ai";
import { buildColumnConfig } from "../filteredEventsListPanel/columnBuilders";
import ExpressionPlots from "./expressionPlots";
import { matchesSearch, rowId, sortByDeviation } from "./helpers";

const { Text } = Typography;

/**
 * Every RNA and protein measurement of a case in one table; the selected row is
 * plotted beside it.
 */
class ExpressionPanel extends Component {
  state = { selectedId: null, filters: {} };

  searchInput = React.createRef();
  sortedRows = [];
  sortedFor = null;

  getRows() {
    const { rows } = this.props;
    if (this.sortedFor !== rows) {
      this.sortedFor = rows;
      this.sortedRows = sortByDeviation(rows);
    }
    return this.sortedRows;
  }

  getGeneColumn() {
    const { t } = this.props;
    const { filters } = this.state;
    const title = t("components.expression-panel.gene");
    return {
      title,
      key: "gene",
      width: 170,
      sorter: (a, b) => (a.genes[0] || a.name).localeCompare(b.genes[0] || b.name),
      render: (_, row) => (
        <>
          <Text strong>{row.genes.join(", ") || row.name}</Text>
          {row.genes.length > 0 && row.genes[0] !== row.name && (
            <div>
              <Text type="secondary">{row.name}</Text>
            </div>
          )}
        </>
      ),
      filteredValue: filters.gene || null,
      onFilter: (value, row) => matchesSearch(row, value),
      filterIcon: (filtered) => (
        <AiOutlineSearch style={{ color: filtered ? "#1677ff" : undefined }} />
      ),
      // The dropdown is still opening when the input mounts, so focus it after.
      filterDropdownProps: {
        onOpenChange: (open) =>
          open && setTimeout(() => this.searchInput.current?.focus(), 100),
      },
      filterDropdown: ({ setSelectedKeys, selectedKeys, confirm, clearFilters }) => (
        <div style={{ padding: 8 }} onKeyDown={(event) => event.stopPropagation()}>
          <Input
            allowClear
            ref={this.searchInput}
            aria-label={title}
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
    };
  }

  getColumns(rows) {
    const { t, caseId, tumorType } = this.props;
    const { filters } = this.state;
    const range = (id, title, width, format) =>
      buildColumnConfig(
        {
          id,
          dataIndex: id,
          title,
          width,
          type: "numeric",
          filterType: "range",
          viewType: "formatted-number",
          rendererProps: { format },
        },
        rows,
        { t },
        filters[id] || null
      );
    return [
      this.getGeneColumn(),
      buildColumnConfig(
        { id: "type", dataIndex: "type", title: t("components.expression-panel.type"), width: 100 },
        rows,
        { t },
        filters.type || null
      ),
      range("value", caseId, 130, ".2f"),
      range("median", t("components.expression-panel.median", { tumorType }), 130, ".2f"),
      range("z", t("components.expression-panel.z"), 110, ".1f"),
      range("pct_type", t("components.expression-panel.pct-type", { tumorType }), 130, ".0f"),
    ];
  }

  render() {
    const { dataset, caseId, tumorType } = this.props;
    const rows = this.getRows();
    const selected =
      rows.find((row) => rowId(row) === this.state.selectedId) || rows[0];
    if (!selected) return null;
    return (
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <Card size="small" style={{ flex: "1 1 740px", minWidth: 0 }}>
          <Table
            size="small"
            rowKey={rowId}
            dataSource={rows}
            columns={this.getColumns(rows)}
            scroll={{ x: "max-content" }}
            pagination={{ showSizeChanger: true, defaultPageSize: 15, pageSizeOptions: [15, 50, 100] }}
            onChange={(_, filters) => this.setState({ filters })}
            rowSelection={{
              type: "radio",
              selectedRowKeys: [rowId(selected)],
              onChange: ([selectedId]) => this.setState({ selectedId }),
            }}
            onRow={(row) => ({
              onClick: () => this.setState({ selectedId: rowId(row) }),
              style: { cursor: "pointer" },
            })}
          />
        </Card>
        <Card style={{ flex: "1 1 560px", minWidth: 0 }}>
          <ExpressionPlots {...{ dataset, caseId, tumorType, row: selected }} />
        </Card>
      </div>
    );
  }
}
ExpressionPanel.propTypes = {
  dataset: PropTypes.object.isRequired,
  caseId: PropTypes.string,
  tumorType: PropTypes.string,
  rows: PropTypes.array,
};
ExpressionPanel.defaultProps = { rows: [] };
export default withTranslation("common")(ExpressionPanel);
