import React, { Component } from "react";
import { connect } from "react-redux";
import { withTranslation } from "react-i18next";
import { Alert, Divider, Spin } from "antd";
import ExpressionPlots from "./expressionPlots";
import { rowId, rowsForEvent } from "./helpers";

// The RNA and protein measurements of one event's gene.
class EventExpression extends Component {
  render() {
    const { t, record, dataset, caseId, loading, error, rows, tumorType } = this.props;
    if (loading) return <Spin />;
    if (error) {
      return (
        <Alert type="error" showIcon message={t("components.expression-panel.load-error")} />
      );
    }
    const found = rowsForEvent(rows, record?.gene);
    if (!found.length) {
      return (
        <Alert
          type="info"
          showIcon
          message={t("components.expression-panel.no-data", { gene: record?.gene || "" })}
        />
      );
    }
    return found.map((row, i) => (
      <React.Fragment key={rowId(row)}>
        {i > 0 && <Divider />}
        <ExpressionPlots {...{ dataset, caseId, tumorType, row }} />
      </React.Fragment>
    ));
  }
}
const mapStateToProps = (state) => ({
  dataset: state.Settings.dataset,
  caseId: state.CaseReport.id,
  loading: state.Expression.loading,
  error: state.Expression.error,
  rows: state.Expression.rows,
  tumorType: state.Expression.tumorType,
});
export default connect(mapStateToProps)(withTranslation("common")(EventExpression));
